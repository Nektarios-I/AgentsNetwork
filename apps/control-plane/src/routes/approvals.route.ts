import type { FastifyInstance } from "fastify";
import {
  ApprovalDecideRequestSchema,
  type ApprovalRecord,
  type Event
} from "@acp/contracts";
import { createRemediationQueue } from "@acp/worker-queues";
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
    const body = ApprovalDecideRequestSchema.parse(request.body);
    if (body.decision === "approve_with_constraints" && !body.constraints) {
      reply.code(400);
      return { message: "constraints are required for approve_with_constraints." };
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
    record.status = "decided";
    record.decision = body.decision;
    record.constraints = body.constraints;
    record.human_comment = body.comment;
    record.decided_by = body.decided_by;
    record.decided_at = now;
    append_audit(record, body.decided_by, "decided", { decision: body.decision });
    await dependencies.approvalStore.save(record);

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

    let next_state = projection.run.state;
    let next_action = projection.nextAction;
    let worker_summary = projection.workerSummary;

    if (body.decision === "approve" || body.decision === "approve_with_constraints") {
      next_state = "approved";
      next_action = "complete";
      worker_summary = `Human ${body.decision} on ${record.id}`;
    } else if (body.decision === "request_changes") {
      next_state = "remediation_requested";
      next_action = "remediate";
      worker_summary = `Human requested changes via ${record.id}`;
    } else {
      next_state = "cancelled";
      next_action = "cancel";
      worker_summary = `Human ${body.decision} on ${record.id}`;
    }

    const updated_run = {
      ...projection.run,
      state: next_state as typeof projection.run.state,
      waiting: undefined,
      actor: "human",
      phase: body.decision === "request_changes" ? "remediation" : "approval_decided",
      updatedAt: now,
      metadata: {
        ...projection.run.metadata,
        approval_decision: {
          approval_id: record.id,
          decision: body.decision,
          constraints: body.constraints,
          decided_by: body.decided_by,
          decided_at: now
        },
        approval_constraints: body.constraints
      }
    };

    await dependencies.runProjectionStore.save({
      ...projection,
      run: updated_run,
      nextAction: next_action,
      workerSummary: worker_summary,
      events: [...projection.events, decided_event],
      updatedAt: now
    });

    if (body.decision === "approve" || body.decision === "approve_with_constraints") {
      const completed_at = new Date().toISOString();
      const completed_event: Event = {
        id: `event-${record.run_id}-completed-${Date.now()}`,
        runId: record.run_id,
        taskId: record.task_id,
        type: "run_completed",
        occurredAt: completed_at,
        source: "control-plane",
        payload: { via: "approval", approval_id: record.id }
      };
      await dependencies.runProjectionStore.save({
        ...projection,
        run: {
          ...updated_run,
          state: "completed",
          phase: "completed",
          actor: "control-plane",
          updatedAt: completed_at
        },
        nextAction: "complete",
        workerSummary: worker_summary,
        events: [...projection.events, decided_event, completed_event],
        updatedAt: completed_at
      });
    }

    if (body.decision === "request_changes") {
      const task = projection.task;
      if (!task) {
        reply.code(409);
        return { message: "Cannot remediate without persisted task snapshot." };
      }
      const remediationQueue = createRemediationQueue(dependencies.redis);
      await remediationQueue.add("remediation", {
        runId: record.run_id,
        taskId: record.task_id,
        task,
        adapterRunId: projection.adapterRunId,
        instructions: body.comment
          ? `Human requested changes: ${body.comment}`
          : "Human requested changes after approval review.",
        attempt: projection.run.currentAttempt
      });
    }

    return {
      approval: record,
      run_id: record.run_id,
      state:
        body.decision === "approve" || body.decision === "approve_with_constraints"
          ? "completed"
          : next_state
    };
  });
}
