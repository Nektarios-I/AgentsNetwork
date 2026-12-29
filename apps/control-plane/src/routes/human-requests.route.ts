import type { FastifyInstance } from "fastify";
import {
  HumanRespondRequestSchema,
  type Event,
  type HumanAnswer,
  type HumanRequest,
  type Run
} from "@acp/contracts";
import { resolve_answer_effect } from "@acp/orchestrator";
import { cancel_run } from "../lib/cancel-run.ts";
import { apply_human_answer, queue_after_answer } from "../lib/human-answer.ts";
import type { DependencyContainer } from "../server/dependency-container.ts";
import { expire_approval_if_needed, expire_human_request_if_needed } from "./wait-expiry.ts";

export function registerHumanRequestsRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  app.get("/human-requests", async (request) => {
    const query = request.query as { limit?: string; open?: string };
    const limit = Number.parseInt(query.limit ?? "50", 10);
    if (query.open === "1" || query.open === "true") {
      const records = await dependencies.humanRequestStore.listOpen(limit);
      const normalized = await Promise.all(
        records.map((record) =>
          expire_human_request_if_needed(
            dependencies.humanRequestStore,
            dependencies.runProjectionStore,
            record
          )
        )
      );
      return normalized.filter((record) => record.status === "open" || record.status === "deferred");
    }
    const records = await dependencies.humanRequestStore.listRecent(limit);
    return Promise.all(
      records.map((record) =>
        expire_human_request_if_needed(
          dependencies.humanRequestStore,
          dependencies.runProjectionStore,
          record
        )
      )
    );
  });

  app.get("/attention", async (request) => {
    const query = request.query as { limit?: string };
    const limit = Number.parseInt(query.limit ?? "50", 10);
    const [raw_approvals, raw_human_requests] = await Promise.all([
      dependencies.approvalStore.listOpen(limit),
      dependencies.humanRequestStore.listOpen(limit)
    ]);
    const [approvals, human_requests] = await Promise.all([
      Promise.all(
        raw_approvals.map((record) =>
          expire_approval_if_needed(dependencies.approvalStore, dependencies.runProjectionStore, record)
        )
      ),
      Promise.all(
        raw_human_requests.map((record) =>
          expire_human_request_if_needed(
            dependencies.humanRequestStore,
            dependencies.runProjectionStore,
            record
          )
        )
      )
    ]);
    return {
      approvals: approvals.filter((record) => record.status === "pending"),
      human_requests: human_requests.filter(
        (record) => record.status === "open" || record.status === "deferred"
      ),
      count:
        approvals.filter((record) => record.status === "pending").length +
        human_requests.filter((record) => record.status === "open" || record.status === "deferred")
          .length
    };
  });

  app.get<{ Params: { runId: string } }>("/runs/:runId/human-requests", async (request) => {
    const records = await dependencies.humanRequestStore.listByRunId(request.params.runId);
    return Promise.all(
      records.map((record) =>
        expire_human_request_if_needed(
          dependencies.humanRequestStore,
          dependencies.runProjectionStore,
          record
        )
      )
    );
  });

  app.get<{ Params: { requestId: string } }>("/human-requests/:requestId", async (request, reply) => {
    const loaded = await dependencies.humanRequestStore.findById(request.params.requestId);
    const record = loaded
      ? await expire_human_request_if_needed(
          dependencies.humanRequestStore,
          dependencies.runProjectionStore,
          loaded
        )
      : undefined;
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

    const loaded = await dependencies.humanRequestStore.findById(request.params.requestId);
    const record = loaded
      ? await expire_human_request_if_needed(
          dependencies.humanRequestStore,
          dependencies.runProjectionStore,
          loaded
        )
      : undefined;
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

    const selected = record.options.find(({ id }) => id === body.selected_option_id);
    const chosen_effect = resolve_answer_effect(record, body.selected_option_id);
    if (!chosen_effect) {
      reply.code(400);
      return {
        message: `Unknown option "${body.selected_option_id}". Choose one of: ${record.options.map(({ id }) => id).join(", ")}.`
      };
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

    const still_waiting = ({ run }: { run: Run }): boolean =>
      run.state === "awaiting_human" && run.waiting?.ref_id === record.id;
    const not_waiting = () => {
      reply.code(409);
      return { message: "The run no longer waits for this answer." };
    };

    if (body.action === "defer") {
      await dependencies.humanRequestStore.save(updated);
      const saved = await dependencies.runProjectionStore.update(record.run_id, (current) => ({
        ...current,
        events: [...current.events, event],
        updatedAt: now
      }));
      return { human_request: updated, state: saved?.run.state };
    }

    if (body.action === "reject" || chosen_effect === "cancel") {
      const cancelled = await cancel_run(dependencies, record.run_id, {
        summary: `Cancelled by the answer to ${record.id}.`,
        payload: { via: "human_request", human_request_id: record.id },
        events: [event],
        still_valid: still_waiting
      });
      if (!cancelled) {
        return not_waiting();
      }
      await dependencies.humanRequestStore.save(updated);
      return { human_request: updated, state: "cancelled" };
    }

    const answer: HumanAnswer = {
      request_id: record.id,
      question: (record.question ?? record.instructions ?? record.context_summary).slice(0, 1_000),
      answer:
        [selected?.label, body.answer_text, body.completion_attestation, body.comment].filter(Boolean).join(". ") || "Go on.",
      // Without submitted work there is nothing to revise yet; the answer goes along with the submission.
      effect: !projection.adapterRunId || body.action === "complete_manual" ? "continue" : chosen_effect,
      fingerprint: record.fingerprint,
      attempt: projection.run.currentAttempt,
      answered_at: now
    };

    // One atomic change, so a second answer or a cancellation at the same moment loses.
    const resumed = await dependencies.runProjectionStore.update(record.run_id, (current) => {
      if (!still_waiting(current)) {
        return undefined;
      }

      const next = apply_human_answer(current, answer, now);
      const grants = (current.run.metadata.budget_grants as number | undefined) ?? 0;
      return {
        ...next,
        run: {
          ...next.run,
          metadata: { ...next.run.metadata, ...(record.topic === "budget" ? { budget_grants: grants + 1 } : {}) }
        },
        workerSummary: `Resumed after human response to ${record.id}`,
        events: [
          ...current.events,
          event,
          {
            id: `event-${record.run_id}-resumed-${Date.now()}`,
            runId: record.run_id,
            taskId: record.task_id,
            type: "run_resumed",
            occurredAt: now,
            source: "control-plane",
            payload: { via: "human_request", human_request_id: record.id, effect: answer.effect }
          }
        ]
      };
    });
    if (!resumed) {
      return not_waiting();
    }

    await dependencies.humanRequestStore.save(updated);
    await queue_after_answer(dependencies, resumed, answer);

    return { human_request: updated, state: resumed.run.state, resumed: true };
  });
}
