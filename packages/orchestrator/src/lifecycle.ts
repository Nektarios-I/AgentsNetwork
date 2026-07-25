import type { RunState } from "@acp/contracts";

export const RunStates: ReadonlyArray<RunState> = [
  "created",
  "validated",
  "queued",
  "submitted",
  "running",
  "waiting_for_external_event",
  "collecting_evidence",
  "review_pending",
  "review_in_progress",
  "review_completed",
  "remediation_requested",
  "awaiting_approval",
  "awaiting_human",
  "approved",
  "completed",
  "failed",
  "cancelled",
  "escalated"
];

export const AllowedTransitions: ReadonlyMap<RunState, ReadonlyArray<RunState>> = new Map([
  ["created", ["validated", "cancelled"]],
  ["validated", ["queued", "cancelled"]],
  ["queued", ["submitted", "cancelled"]],
  ["submitted", ["running", "failed", "cancelled"]],
  ["running", ["waiting_for_external_event", "collecting_evidence", "failed", "cancelled"]],
  ["waiting_for_external_event", ["running", "collecting_evidence", "cancelled"]],
  ["collecting_evidence", ["review_pending", "failed"]],
  ["review_pending", ["review_in_progress"]],
  ["review_in_progress", ["review_completed", "failed"]],
  [
    "review_completed",
    ["remediation_requested", "awaiting_approval", "awaiting_human", "approved", "escalated"]
  ],
  [
    "remediation_requested",
    ["running", "waiting_for_external_event", "awaiting_human", "failed", "escalated"]
  ],
  ["awaiting_approval", ["approved", "running", "remediation_requested", "cancelled", "escalated"]],
  ["awaiting_human", ["running", "cancelled", "escalated"]],
  ["approved", ["completed"]],
  ["completed", []],
  ["failed", []],
  ["cancelled", []],
  ["escalated", []]
]);
