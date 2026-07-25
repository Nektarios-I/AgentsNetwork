import type { FastifyInstance } from "fastify";
import {
  HumanRespondRequestSchema,
  type Event,
  type HumanRequest
} from "@acp/contracts";
import { createRunTaskQueue } from "@acp/worker-queues";
import type { DependencyContainer } from "../server/dependency-container.ts";

export function registerHumanRequestsRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  app.get("/human-requests", async (request) => {
    const query = request.query as { limit?: string; open?: string };
    const limit = Number.parseInt(query.limit ?? "50", 10);
    if (query.open === "1" || query.open === "true") {
      return dependencies.humanRequestStore.listOpen(limit);
    }
    return dependencies.humanRequestStore.listRecent(limit);
  });

  app.get("/attention", async (request) => {
    const query = request.query as { limit?: string };
    const limit = Number.parseInt(query.limit ?? "50", 10);
    const [approvals, human_requests] = await Promise.all([
      dependencies.approvalStore.listOpen(limit),
      dependencies.humanRequestStore.listOpen(limit)
    ]);
    return {
      approvals,
      human_requests,
      count: approvals.length + human_requests.length
    };
  });

  app.get<{ Params: { runId: string } }>("/runs/:runId/human-requests", async (request) => {
    return dependencies.humanRequestStore.listByRunId(request.params.runId);
  });

  app.get<{ Params: { requestId: string } }>("/human-requests/:requestId", async (request, reply) => {
    const record = await dependencies.humanRequestStore.findById(request.params.requestId);
    if (!record) {
      reply.code(404);
      return { message: "Human request not found." };
    }
    return record;
  });

  app.post<{ Params: { requestId: string } }>("/human-requests/:requestId/respond", async (request, reply) => {
    let body;
    try {
      body = HumanRespondRequestSchema.parse(request.body);
    } catch (error) {
      reply.code(400);
      return {
        message: error instanceof Error ? error.message : "Invalid human response payload."
      };
    }

    const record = await dependencies.humanRequestStore.findById(request.params.requestId);
    if (!record) {
      reply.code(404);
      return { message: "Human request not found." };
    }

    if (record.status !== "open" && record.status !== "deferred") {
      reply.code(409);
      return { message: `Human request is not open (status=${record.status}).` };
    }

    const projection = await dependencies.runProjectionStore.findByRunId(record.run_id);
    if (!projection?.task) {
      reply.code(409);
      return { message: "Cannot respond without persisted task snapshot on run projection." };
    }

    const now = new Date().toISOString();
    const updated: HumanRequest = {
      ...record,
      responded_by: body.responded_by,
      responded_at: now,
      secret_ref: body.secret_ref ?? record.secret_ref,
      completion_attestation: body.completion_attestation,
      response_payload: {
        ...(body.response_payload ?? {}),
        ...(body.selected_option_id ? { selected_option_id: body.selected_option_id } : {}),
        ...(body.answer_text ? { answer_text: body.answer_text } : {}),
        ...(body.comment ? { comment: body.comment } : {})
      },
      status:
        body.action === "defer"
          ? "deferred"
          : body.action === "reject"
            ? "rejected"
            : body.action === "complete_manual"
              ? "completed"
              : "answered"
    };

    await dependencies.humanRequestStore.save(updated);

    const event: Event = {
      id: `event-${record.run_id}-human-input-${Date.now()}`,
      runId: record.run_id,
      taskId: record.task_id,
      type: "human_input_received",
      occurredAt: now,
      source: "control-plane",
      payload: {
        human_request_id: record.id,
        action: body.action,
        responded_by: body.responded_by
      }
    };

    if (body.action === "defer") {
      await dependencies.runProjectionStore.save({
        ...projection,
        events: [...projection.events, event],
        updatedAt: now
      });
      return { human_request: updated, state: projection.run.state };
    }

    if (body.action === "reject") {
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
        workerSummary: `Human rejected request ${record.id}`,
        events: [
          ...projection.events,
          event,
          {
            id: `event-${record.run_id}-cancelled-${Date.now()}`,
            runId: record.run_id,
            taskId: record.task_id,
            type: "run_cancelled",
            occurredAt: now,
            source: "control-plane",
            payload: { via: "human_request", human_request_id: record.id }
          }
        ],
        updatedAt: now
      });
      return { human_request: updated, state: "cancelled" };
    }

    const resumed_run = {
      ...projection.run,
      state: "queued" as const,
      waiting: undefined,
      phase: "resumed",
      actor: "control-plane",
      updatedAt: now,
      metadata: {
        ...projection.run.metadata,
        human_response: {
          human_request_id: record.id,
          action: body.action,
          selected_option_id: body.selected_option_id,
          answer_text: body.answer_text,
          secret_ref: body.secret_ref,
          completion_attestation: body.completion_attestation
        }
      }
    };

    const resume_event: Event = {
      id: `event-${record.run_id}-resumed-${Date.now()}`,
      runId: record.run_id,
      taskId: record.task_id,
      type: "run_resumed",
      occurredAt: now,
      source: "control-plane",
      payload: { via: "human_request", human_request_id: record.id }
    };

    await dependencies.runProjectionStore.save({
      ...projection,
      run: resumed_run,
      nextAction: "retry",
      workerSummary: `Resumed after human response to ${record.id}`,
      events: [...projection.events, event, resume_event],
      updatedAt: now
    });

    const queue = createRunTaskQueue(dependencies.redis);
    await queue.add("run-task", {
      taskId: record.task_id,
      runId: record.run_id,
      task: projection.task
    });

    return { human_request: updated, state: "queued", resumed: true };
  });
}
