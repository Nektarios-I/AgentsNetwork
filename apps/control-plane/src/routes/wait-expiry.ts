import type { ApprovalRecord, Event, HumanRequest } from "@acp/contracts";
import type { ApprovalStore, HumanRequestStore, RunProjectionStore } from "@acp/persistence";

function is_past(deadline: string | undefined): boolean {
  return Boolean(deadline) && Date.parse(deadline as string) < Date.now();
}

async function escalate_waiting_run(
  runProjectionStore: RunProjectionStore,
  record: { id: string; run_id: string; task_id: string },
  state: "awaiting_approval" | "awaiting_human",
  payload: { via: string } & Record<string, string>,
  summary: string
): Promise<void> {
  const now = new Date().toISOString();
  await runProjectionStore.update(record.run_id, (current) => {
    if (current.run.state !== state || current.run.waiting?.ref_id !== record.id) {
      return undefined;
    }

    const event: Event = {
      id: `event-${record.run_id}-${payload.via}-${Date.now()}`,
      runId: record.run_id,
      taskId: record.task_id,
      type: "run_escalated",
      occurredAt: now,
      source: "control-plane",
      payload
    };
    return {
      ...current,
      run: {
        ...current.run,
        state: "escalated",
        waiting: undefined,
        phase: "expired",
        actor: "system",
        updatedAt: now,
        metadata: { ...current.run.metadata, [payload.via]: { ...payload, expired_at: now } }
      },
      nextAction: "escalate",
      workerSummary: summary,
      events: [...current.events, event],
      updatedAt: now
    };
  });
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

  await escalate_waiting_run(runProjectionStore, record, "awaiting_approval", {
    via: "approval_expiry",
    approval_id: record.id
  }, `Approval ${record.id} expired.`);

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

  await escalate_waiting_run(runProjectionStore, record, "awaiting_human", {
    via: "human_request_expiry",
    human_request_id: record.id
  }, `Human request ${record.id} expired.`);

  return updated;
}
