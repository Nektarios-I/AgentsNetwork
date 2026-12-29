import type { FastifyInstance } from "fastify";
import {
  ApprovalDecideRequestSchema,
  type ApprovalRecord,
  type Event,
  type HumanAnswer
} from "@acp/contracts";
import { cancel_run } from "../lib/cancel-run.ts";
import { apply_human_answer, queue_after_answer } from "../lib/human-answer.ts";
import type { RunProjection } from "@acp/persistence";
import type { DependencyContainer } from "../server/dependency-container.ts";
import { expire_approval_if_needed } from "./wait-expiry.ts";

function append_audit(record: ApprovalRecord, actor: string, action: string, detail: Record<string, unknown> = {}) {
  record.audit_history = [
    ...record.audit_history,
    {
      at: new Date().toISOString(),
      actor,
      action,
      detail
    }
  ];
}

export function registerApprovalsRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  app.get("/approvals", async (request) => {
    const query = request.query as { limit?: string; open?: string };
    const limit = Number.parseInt(query.limit ?? "50", 10);
    if (query.open === "1" || query.open === "true") {
      const records = await dependencies.approvalStore.listOpen(limit);
      const normalized = await Promise.all(
        records.map((record) =>
          expire_approval_if_needed(dependencies.approvalStore, dependencies.runProjectionStore, record)
        )
      );
      return normalized.filter((record) => record.status === "pending");
    }
    const records = await dependencies.approvalStore.listRecent(limit);
    return Promise.all(
      records.map((record) =>
        expire_approval_if_needed(dependencies.approvalStore, dependencies.runProjectionStore, record)
      )
    );
  });

  app.get<{ Params: { runId: string } }>("/runs/:runId/approvals", async (request) => {
    const records = await dependencies.approvalStore.listByRunId(request.params.runId);
    return Promise.all(
      records.map((record) =>
        expire_approval_if_needed(dependencies.approvalStore, dependencies.runProjectionStore, record)
      )
    );
  });

  app.get<{ Params: { approvalId: string } }>("/approvals/:approvalId", async (request, reply) => {
    const loaded = await dependencies.approvalStore.findById(request.params.approvalId);
    const record = loaded
      ? await expire_approval_if_needed(dependencies.approvalStore, dependencies.runProjectionStore, loaded)
      : undefined;
    if (!record) {
      reply.code(404);
      return { message: "Approval not found." };
    }
    return record;
  });

  app.post<{ Params: { approvalId: string } }>("/approvals/:approvalId/decide", async (request, reply) => {
    const parsed = ApprovalDecideRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      reply.code(400);
      return { message: "The decision is not valid.", issues: parsed.error.issues };
    }
    const body = parsed.data;
    if (body.decision === "approve_with_constraints" || body.constraints) {
      // An approval completes the run, so nothing would run under a constraint.
      reply.code(400);
      return {
        message:
          "Constraints cannot be enforced: an approval completes the run and nothing runs afterwards. " +
          "Use approve, or request_changes with a comment that says what to limit."
      };
    }

    const loaded = await dependencies.approvalStore.findById(request.params.approvalId);
    const record = loaded
      ? await expire_approval_if_needed(dependencies.approvalStore, dependencies.runProjectionStore, loaded)
      : undefined;
    if (!record) {
      reply.code(404);
      return { message: "Approval not found." };
    }

    if (record.status !== "pending") {
      reply.code(409);
      return { message: `Approval is not pending (status=${record.status}).` };
    }

    const projection = await dependencies.runProjectionStore.findByRunId(record.run_id);
    if (!projection) {
      reply.code(404);
      return { message: "Run projection not found." };
    }

    const evidence_summary = projection.run.metadata?.workerOutcome as
      | { evidenceBundleId?: string; evidenceLevel?: string }
      | undefined;
    if (projection.evidenceBundleId && record.evidence_bundle_id === projection.evidenceBundleId) {
      // Prefer projection metadata hash; do not fall back to the approval's own hash
      // (that would make mismatch checks a no-op for unchanged records).
      const stored_hash = projection.run.metadata?.evidence_hash as string | undefined;
      if (stored_hash && stored_hash !== record.evidence_hash) {
        const now = new Date().toISOString();
        record.status = "invalidated";
        append_audit(record, "system", "invalidated", { reason: "evidence_hash_mismatch" });
        await dependencies.approvalStore.save(record);
        const invalidated_event: Event = {
          id: `event-${record.run_id}-approval-invalidated-${Date.now()}`,
          runId: record.run_id,
          taskId: record.task_id,
          type: "approval_invalidated",
          occurredAt: now,
          source: "control-plane",
          payload: { approval_id: record.id, reason: "evidence_hash_mismatch" }
        };
        await dependencies.runProjectionStore.save({
          ...projection,
          events: [...projection.events, invalidated_event],
          updatedAt: now
        });
        reply.code(409);
        return { message: "Approval invalidated because evidence changed." };
      }
    } else if (evidence_summary?.evidenceBundleId && record.evidence_bundle_id && evidence_summary.evidenceBundleId !== record.evidence_bundle_id) {
      const now = new Date().toISOString();
      record.status = "invalidated";
      append_audit(record, "system", "invalidated", { reason: "evidence_bundle_changed" });
      await dependencies.approvalStore.save(record);
      const invalidated_event: Event = {
        id: `event-${record.run_id}-approval-invalidated-${Date.now()}`,
        runId: record.run_id,
        taskId: record.task_id,
        type: "approval_invalidated",
        occurredAt: now,
        source: "control-plane",
        payload: { approval_id: record.id, reason: "evidence_bundle_changed" }
      };
      await dependencies.runProjectionStore.save({
        ...projection,
        events: [...projection.events, invalidated_event],
        updatedAt: now
      });
      reply.code(409);
      return { message: "Approval invalidated because evidence bundle changed." };
    }

    const now = new Date().toISOString();
    const still_waiting = (current: RunProjection): boolean =>
      current.run.state === "awaiting_approval" && current.run.waiting?.ref_id === record.id;
    const decided_event: Event = {
      id: `event-${record.run_id}-approval-decided-${Date.now()}`,
      runId: record.run_id,
      taskId: record.task_id,
      type: "approval_decided",
      occurredAt: now,
      source: "control-plane",
      payload: {
        approval_id: record.id,
        decision: body.decision,
        decided_by: body.decided_by
      }
    };
    const metadata = {
      approval_decision: {
        approval_id: record.id,
        decision: body.decision,
        decided_by: body.decided_by,
        decided_at: now
      }
    };
    const answer: HumanAnswer = {
      request_id: record.id,
      question: "Is the change good as it is?",
      answer: body.comment ?? "No. Improve the change and check it against the objective again.",
      effect: "revise",
      attempt: projection.run.currentAttempt,
      answered_at: now
    };

    if (body.decision === "request_changes" && !projection.task) {
      reply.code(409);
      return { message: "Cannot remediate without persisted task snapshot." };
    }

    // One atomic change, so a second decision or a cancellation at the same moment loses.
    let saved: RunProjection | undefined;
    if (body.decision === "approve") {
      saved = await dependencies.runProjectionStore.update(record.run_id, (current) =>
        still_waiting(current)
          ? {
              ...current,
              run: {
                ...current.run,
                state: "completed",
                waiting: undefined,
                phase: "completed",
                actor: "human",
                updatedAt: now,
                metadata: { ...current.run.metadata, ...metadata }
              },
              nextAction: "complete",
              workerSummary: `Human approve on ${record.id}`,
              events: [
                ...current.events,
                decided_event,
                {
                  ...decided_event,
                  id: `event-${record.run_id}-completed-${Date.now()}`,
                  type: "run_completed",
                  payload: { via: "approval", approval_id: record.id }
                }
              ],
              updatedAt: now
            }
          : undefined
      );
    } else if (body.decision === "request_changes") {
      saved = await dependencies.runProjectionStore.update(record.run_id, (current) => {
        if (!still_waiting(current)) {
          return undefined;
        }
        const next = apply_human_answer(current, answer, now);
        return {
          ...next,
          run: { ...next.run, metadata: { ...next.run.metadata, ...metadata } },
          workerSummary: `Human requested changes via ${record.id}`,
          events: [...current.events, decided_event]
        };
      });
    } else {
      saved = await cancel_run(dependencies, record.run_id, {
        summary: `Human ${body.decision} on ${record.id}`,
        payload: { via: "approval", approval_id: record.id },
        events: [decided_event],
        still_valid: still_waiting
      });
    }

    if (!saved) {
      reply.code(409);
      return { message: "The run no longer waits for this approval." };
    }

    record.status = "decided";
    record.decision = body.decision;
    record.human_comment = body.comment;
    record.decided_by = body.decided_by;
    record.decided_at = now;
    append_audit(record, body.decided_by, "decided", { decision: body.decision });
    await dependencies.approvalStore.save(record);

    if (body.decision === "request_changes") {
      await queue_after_answer(dependencies, saved, answer);
    }

    return { approval: record, run_id: record.run_id, state: saved.run.state };
  });
}
