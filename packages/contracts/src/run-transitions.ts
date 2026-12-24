import type { RunState } from "./run.schema.ts";

/** What the review of finished work can lead to. */
const OUTCOMES: ReadonlyArray<RunState> = [
  "remediation_requested",
  "waiting_for_external_event",
  "awaiting_approval",
  "awaiting_human",
  "approved",
  "completed",
  "failed",
  "cancelled",
  "escalated"
];

/** Every legal change of a run's state. The run store refuses all others. */
export const RUN_TRANSITIONS: Readonly<Record<RunState, ReadonlyArray<RunState>>> = {
  created: ["validated", "queued", "failed", "cancelled"],
  validated: ["queued", "failed", "cancelled"],
  queued: ["submitted", "running", "waiting_for_external_event", "collecting_evidence", "awaiting_human", "failed", "cancelled", "escalated"],
  submitted: ["running", "waiting_for_external_event", "collecting_evidence", "awaiting_human", "failed", "cancelled"],
  running: ["waiting_for_external_event", "collecting_evidence", "awaiting_human", "failed", "cancelled", "escalated"],
  waiting_for_external_event: ["running", "collecting_evidence", "awaiting_human", "failed", "cancelled", "escalated"],
  collecting_evidence: ["running", "review_pending", "review_in_progress", ...OUTCOMES],
  review_pending: ["review_in_progress", "failed", "cancelled"],
  // Back to collecting when ACP was restarted during the review.
  review_in_progress: ["collecting_evidence", "review_completed", ...OUTCOMES],
  review_completed: OUTCOMES,
  remediation_requested: ["running", "awaiting_human", "failed", "cancelled", "escalated"],
  awaiting_approval: ["approved", "completed", "remediation_requested", "failed", "cancelled", "escalated"],
  awaiting_human: ["queued", "remediation_requested", "failed", "cancelled", "escalated"],
  approved: ["completed", "failed", "cancelled"],
  completed: [],
  // Only an explicit resume by the user queues a failed run again.
  failed: ["queued"],
  cancelled: [],
  escalated: []
};

export function can_change_run_state(from: RunState, to: RunState): boolean {
  return from === to || RUN_TRANSITIONS[from].includes(to);
}

/** Nothing happens to such a run any more, unless the user resumes a failed one. */
export function is_run_ended(state: RunState): boolean {
  return state === "completed" || state === "failed" || state === "cancelled" || state === "escalated";
}
