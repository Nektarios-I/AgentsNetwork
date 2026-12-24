import type { FastifyInstance } from "fastify";
import type { Event } from "@acp/contracts";
import { createRunTaskQueue } from "@acp/worker-queues";
import type { DependencyContainer } from "../server/dependency-container.ts";

export function registerRunsRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  app.get<{ Querystring: { limit?: string } }>("/runs", async (request) => {
    const parsedLimit = Number.parseInt(request.query.limit ?? "20", 10);
    const limit = Number.isFinite(parsedLimit) ? parsedLimit : 20;
    return dependencies.runProjectionStore.listRecent(limit);
  });

  app.get<{ Params: { runId: string } }>("/runs/:runId", async (request, reply) => {
    const projection = await dependencies.runProjectionStore.findByRunId(request.params.runId);
    if (projection) {
      dependencies.runRepository.save(projection.run);
      if (projection.task) {
        dependencies.taskRepository.save(projection.task);
      }
      for (const event of projection.events) {
        dependencies.eventRepository.append(event);
      }

      return {
        ...projection.run,
        task: projection.task,
        risk_tier: projection.run.risk_tier ?? projection.task?.risk_tier ?? "medium",
        phase: projection.run.phase,
        actor: projection.run.actor,
        cycle: projection.run.cycle ?? projection.run.currentAttempt,
        cycle_reason:
          projection.collaboration_summary?.current_reason ??
          (projection.run.metadata?.cycle_reason as string | undefined),
        waiting: projection.run.waiting,
        active_policy: projection.active_policy,
        next_action: projection.nextAction,
        worker_summary: projection.workerSummary,
        last_review_verdict: projection.last_review_verdict,
        findings:
          projection.collaboration_summary?.unresolved_findings ??
          (projection.run.metadata?.findings as unknown[] | undefined) ??
          [],
        collaboration_summary: projection.collaboration_summary,
        usage_summary: projection.usage_summary,
        budget_status: projection.budget_status,
        attention: {
          approval_id:
            projection.run.waiting?.kind === "approval" ? projection.run.waiting.ref_id : undefined,
          human_request_id:
            projection.run.waiting?.kind === "human" ? projection.run.waiting.ref_id : undefined
        }
      };
    }

    const run = dependencies.runRepository.findById(request.params.runId);
    if (!run) {
      reply.code(404);
      return { message: "Run not found." };
    }

    return run;
  });

  app.get<{ Params: { runId: string } }>("/runs/:runId/events", async (request) => {
    const projection = await dependencies.runProjectionStore.findByRunId(request.params.runId);
    if (projection) {
      for (const event of projection.events) {
        dependencies.eventRepository.append(event);
      }
    }

    return dependencies.eventRepository.listByRunId(request.params.runId);
  });

  app.post<{ Params: { runId: string } }>("/runs/:runId/cancel", async (request, reply) => {
    const projection = await dependencies.runProjectionStore.findByRunId(request.params.runId);
    if (!projection) {
      reply.code(404);
      return { message: "Run not found." };
    }

    const terminal = new Set(["completed", "failed", "cancelled", "escalated"]);
    if (terminal.has(projection.run.state)) {
      reply.code(409);
      return { message: `Run is already terminal (${projection.run.state}).` };
    }

    const now = new Date().toISOString();
    const event: Event = {
      id: `event-${projection.run.id}-cancel-${Date.now()}`,
      runId: projection.run.id,
      taskId: projection.run.taskId,
      type: "run_cancel_requested",
      occurredAt: now,
      source: "control-plane",
      payload: {}
    };
    const cancelled_event: Event = {
      id: `event-${projection.run.id}-cancelled-${Date.now()}`,
      runId: projection.run.id,
      taskId: projection.run.taskId,
      type: "run_cancelled",
      occurredAt: now,
      source: "control-plane",
      payload: {}
    };

    await dependencies.runProjectionStore.save({
      ...projection,
      run: {
        ...projection.run,
        state: "cancelled",
        waiting: undefined,
        phase: "cancelled",
        actor: "human",
        updatedAt: now
      },
      nextAction: "cancel",
      workerSummary: "Cancelled by operator.",
      events: [...projection.events, event, cancelled_event],
      updatedAt: now
    });

    return { runId: projection.run.id, state: "cancelled" };
  });

  app.post<{ Params: { runId: string } }>("/runs/:runId/resume", async (request, reply) => {
    const projection = await dependencies.runProjectionStore.findByRunId(request.params.runId);
    if (!projection) {
      reply.code(404);
      return { message: "Run not found." };
    }

    if (projection.run.waiting) {
      reply.code(409);
      return {
        message: `Run is still waiting for ${projection.run.waiting.kind} (${projection.run.waiting.ref_id}).`
      };
    }

    if (!projection.task) {
      reply.code(409);
      return { message: "Cannot resume without persisted task snapshot." };
    }

    const resumable = new Set(["queued", "awaiting_approval", "awaiting_human", "running", "remediation_requested"]);
    if (!resumable.has(projection.run.state) && projection.run.state !== "failed") {
      // allow explicit resume only from non-terminal cleared waits or queued
      if (projection.run.state !== "queued") {
        reply.code(409);
        return { message: `Run state ${projection.run.state} is not resumable.` };
      }
    }

    const now = new Date().toISOString();
    const event: Event = {
      id: `event-${projection.run.id}-resumed-${Date.now()}`,
      runId: projection.run.id,
      taskId: projection.run.taskId,
      type: "run_resumed",
      occurredAt: now,
      source: "control-plane",
      payload: { via: "manual_resume" }
    };

    await dependencies.runProjectionStore.save({
      ...projection,
      run: {
        ...projection.run,
        state: "queued",
        phase: "resumed",
        actor: "control-plane",
        updatedAt: now
      },
      nextAction: "retry",
      workerSummary: "Manually resumed by operator.",
      events: [...projection.events, event],
      updatedAt: now
    });

    const queue = createRunTaskQueue(dependencies.redis);
    await queue.add("run-task", {
      taskId: projection.run.taskId,
      runId: projection.run.id,
      task: projection.task
    });

    return { runId: projection.run.id, state: "queued", resumed: true };
  });

  app.get<{ Params: { runId: string } }>("/runs/:runId/usage", async (request, reply) => {
    const projection = await dependencies.runProjectionStore.findByRunId(request.params.runId);
    if (!projection) {
      reply.code(404);
      return { message: "Run not found." };
    }

    const records = await dependencies.usageStore.listByRunId(request.params.runId);
    const aggregate = await dependencies.usageStore.aggregateByRunId(
      request.params.runId,
      projection.task?.id ?? projection.run.taskId
    );

    return {
      runId: request.params.runId,
      records,
      aggregate,
      budget_status: projection.budget_status ?? {
        enabled: false,
        state: "ok",
        reasons: [],
        limits: {},
        usage: {}
      },
      honesty: {
        invents_numbers: false,
        has_unavailable: aggregate.has_unavailable,
        has_estimated: aggregate.has_estimated,
        note: aggregate.has_unavailable
          ? "Some usage entries are unavailable; token/cost totals may be incomplete."
          : aggregate.has_estimated
            ? "Some usage entries are locally estimated and labeled as such."
            : records.length === 0
              ? "No usage recorded for this run yet."
              : "Usage values are provider-reported or explicitly labeled."
      }
    };
  });
}
