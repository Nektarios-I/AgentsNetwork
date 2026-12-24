import type { FastifyInstance } from "fastify";
import type { RunProjection } from "@acp/persistence";
import { createRunTaskQueue } from "@acp/worker-queues";
import { cancel_run } from "../lib/cancel-run.ts";
import type { DependencyContainer } from "../server/dependency-container.ts";

/** Submitted work is used again, finished or not. Only work that did not succeed is submitted anew. */
function has_usable_work({ adapterRunId, run }: RunProjection): boolean {
  const status = run.metadata.adapterStatusResult as { state?: string } | undefined;
  return Boolean(adapterRunId) && status?.state !== "failed" && status?.state !== "cancelled";
}

/** Asks the worker for its state again from the start, unless it already reported a result. */
function with_new_polling(projection: RunProjection): RunProjection {
  const { adapterPoll, ...metadata } = projection.run.metadata;
  return (adapterPoll as { completedAt?: string } | undefined)?.completedAt
    ? projection
    : { ...projection, run: { ...projection.run, metadata } };
}

/** The next job submits the task anew. The workspace baseline stays, so the diff still shows everything. */
function without_submission(projection: RunProjection): RunProjection {
  const { submission_started_at, adapterPoll, adapterStatusResult, adapterSubmissionResult, ...metadata } =
    projection.run.metadata;
  void [submission_started_at, adapterPoll, adapterStatusResult, adapterSubmissionResult];
  return { ...projection, adapterRunId: "", run: { ...projection.run, metadata } };
}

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
        human_answers: projection.human_answers ?? [],
        cancellation: projection.cancellation,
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
    const { runId } = request.params;
    const cancelled = await cancel_run(dependencies, runId, { summary: "Cancelled by operator." });
    if (cancelled) {
      return { runId, state: "cancelled", cancellation: cancelled.cancellation };
    }

    const projection = await dependencies.runProjectionStore.findByRunId(runId);
    reply.code(projection ? 409 : 404);
    return { message: projection ? `Run is already terminal (${projection.run.state}).` : "Run not found." };
  });

  app.post<{ Params: { runId: string } }>("/runs/:runId/resume", async (request, reply) => {
    const { runId } = request.params;
    const projection = await dependencies.runProjectionStore.findByRunId(runId);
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

    const task = projection.task;
    if (!task) {
      reply.code(409);
      return { message: "Cannot resume without persisted task snapshot." };
    }

    const now = new Date().toISOString();
    const resumed = await dependencies.runProjectionStore.update(runId, (current) => {
      if (current.run.state !== "failed" && current.run.state !== "queued") {
        return undefined;
      }

      const next: RunProjection = {
        ...current,
        run: {
          ...current.run,
          state: "queued",
          phase: "resumed",
          actor: "control-plane",
          updatedAt: now,
          metadata: { ...current.run.metadata, deadline_at: undefined }
        },
        nextAction: "retry",
        workerSummary: "Manually resumed by operator.",
        events: [
          ...current.events,
          {
            id: `event-${runId}-resumed-${Date.now()}`,
            runId,
            taskId: current.run.taskId,
            type: "run_resumed",
            occurredAt: now,
            source: "control-plane",
            payload: { via: "manual_resume" }
          }
        ],
        updatedAt: now
      };
      return has_usable_work(current) ? with_new_polling(next) : without_submission(next);
    });

    if (!resumed) {
      reply.code(409);
      return { message: `Run state ${projection.run.state} is not resumable.` };
    }

    await createRunTaskQueue(dependencies.redis).add("run-task", { taskId: task.id, runId, task });

    return { runId, state: "queued", resumed: true };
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
