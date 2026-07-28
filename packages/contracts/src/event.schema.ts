import { z } from "zod";

export const EventTypeSchema = z.enum([
  "task_created",
  "task_validated",
  "run_queued",
  "run_submitted",
  "run_started",
  "run_waiting_for_external_event",
  "run_collecting_evidence",
  "review_requested",
  "review_completed",
  "remediation_requested",
  "remediation_followup_sent",
  "collaboration_cycle_started",
  "local_checks_failed",
  "non_progress_detected",
  "usage_recorded",
  "budget_warning",
  "budget_exhausted",
  "duplicate_submit_detected",
  "approval_requested",
  "approval_decided",
  "approval_invalidated",
  "human_input_requested",
  "human_input_received",
  "run_resumed",
  "run_cancel_requested",
  "run_approved",
  "run_completed",
  "run_failed",
  "run_cancelled",
  "run_escalated"
]);

export const EventSchema = z.object({
  id: z.string().min(1),
  runId: z.string().min(1),
  taskId: z.string().min(1),
  type: EventTypeSchema,
  occurredAt: z.string().datetime(),
  source: z.string().min(1),
  payload: z.record(z.string(), z.unknown()).default({})
});

export type EventType = z.infer<typeof EventTypeSchema>;
export type Event = z.infer<typeof EventSchema>;
