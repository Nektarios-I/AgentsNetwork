import type { ApprovalRecord, Event, HumanRequest } from "@acp/contracts";
import type { ApprovalStore, HumanRequestStore, RunProjectionStore } from "@acp/persistence";

function is_past(deadline: string | undefined): boolean {
  return Boolean(deadline) && Date.parse(deadline as string) < Date.now();
}

export async function expire_approval_if_needed(
  approvalStore: ApprovalStore,
  runProjectionStore: RunProjectionStore,
  record: ApprovalRecord
): Promise<ApprovalRecord> {
  if (record.status !== "pending" || !is_past(record.expires_at)) {
    return record;
  }

  const now = new Date().toISOString();
  const updated: ApprovalRecord = {
    ...record,
    status: "expired",
    audit_history: [
      ...record.audit_history,
      {
        at: now,
        actor: "system",
        action: "expired",
        detail: {}
      }
    ]
  };
  await approvalStore.save(updated);

  const projection = await runProjectionStore.findByRunId(record.run_id);
  if (
    projection &&
    projection.run.state === "awaiting_approval" &&
    projection.run.waiting?.kind === "approval" &&
    projection.run.waiting.ref_id === record.id
  ) {
    const escalated_event: Event = {
      id: `event-${record.run_id}-approval-expired-${Date.now()}`,
      runId: record.run_id,
      taskId: record.task_id,
      type: "run_escalated",
      occurredAt: now,
      source: "control-plane",
      payload: { via: "approval_expiry", approval_id: record.id }
    };

    await runProjectionStore.save({
      ...projection,
      run: {
        ...projection.run,
        state: "escalated",
        waiting: undefined,
        phase: "expired",
        actor: "system",
        updatedAt: now,
        metadata: {
          ...projection.run.metadata,
          approval_expiry: {
            approval_id: record.id,
            expired_at: now
          }
        }
      },
      nextAction: "escalate",
      workerSummary: `Approval ${record.id} expired.`,
      events: [...projection.events, escalated_event],
      updatedAt: now
    });
  }

  return updated;
}

export async function expire_human_request_if_needed(
  humanRequestStore: HumanRequestStore,
  runProjectionStore: RunProjectionStore,
  record: HumanRequest
): Promise<HumanRequest> {
  if ((record.status !== "open" && record.status !== "deferred") || !is_past(record.deadline)) {
    return record;
  }

  const now = new Date().toISOString();
  const updated: HumanRequest = {
    ...record,
    status: "expired",
    responded_at: now,
    responded_by: record.responded_by ?? "system"
  };
  await humanRequestStore.save(updated);

  const projection = await runProjectionStore.findByRunId(record.run_id);
  if (
    projection &&
    projection.run.state === "awaiting_human" &&
    projection.run.waiting?.kind === "human" &&
    projection.run.waiting.ref_id === record.id
  ) {
    const escalated_event: Event = {
      id: `event-${record.run_id}-human-expired-${Date.now()}`,
      runId: record.run_id,
      taskId: record.task_id,
      type: "run_escalated",
      occurredAt: now,
      source: "control-plane",
      payload: { via: "human_request_expiry", human_request_id: record.id }
    };

    await runProjectionStore.save({
      ...projection,
      run: {
        ...projection.run,
        state: "escalated",
        waiting: undefined,
        phase: "expired",
        actor: "system",
        updatedAt: now,
        metadata: {
          ...projection.run.metadata,
          human_request_expiry: {
            human_request_id: record.id,
            expired_at: now
          }
        }
      },
      nextAction: "escalate",
      workerSummary: `Human request ${record.id} expired.`,
      events: [...projection.events, escalated_event],
      updatedAt: now
    });
  }

  return updated;
}
