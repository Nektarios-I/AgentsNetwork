import { z } from "zod";
import { RiskTierSchema } from "./risk.schema.ts";

export const RunStateSchema = z.enum([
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
]);

/** What the orchestrator decided to do next with a run. */
export const NextActionSchema = z.enum([
  "complete",
  "remediate",
  "retry",
  "escalate",
  "cancel",
  "await_approval",
  "await_human",
  "await_checks"
]);

export const RunWaitingKindSchema = z.enum(["approval", "human", "checks"]);

export const RunWaitingSchema = z.object({
  kind: RunWaitingKindSchema,
  ref_id: z.string().min(1),
  reason: z.string().min(1).optional()
});

export const RunSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  adapterId: z.string().min(1),
  state: RunStateSchema,
  externalRunId: z.string().min(1).optional(),
  currentAttempt: z.number().int().nonnegative().default(0),
  risk_tier: RiskTierSchema.optional(),
  phase: z.string().min(1).optional(),
  actor: z.string().min(1).optional(),
  cycle: z.number().int().nonnegative().optional(),
  waiting: RunWaitingSchema.optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  metadata: z.record(z.string(), z.unknown()).default({})
});

/** What became of the worker's work when a run was cancelled. */
export const RunCancellationSchema = z.object({
  requested_at: z.string().datetime(),
  /** Missing until the worker was asked to stop. */
  worker_stopped: z.boolean().optional(),
  message: z.string().min(1)
});

/** What became of a completed run's pull request. */
export const RunDeliverySchema = z.object({
  /** "skipped": nothing changed, or pull requests are not set up and the work stays on its local branch. */
  status: z.enum(["pending", "retrying", "delivered", "failed", "skipped"]),
  attempts: z.number().int().nonnegative(),
  url: z.string().url().optional(),
  error: z.string().min(1).optional(),
  next_try_at: z.string().datetime().optional()
});

export type RunDelivery = z.infer<typeof RunDeliverySchema>;
export type RunCancellation = z.infer<typeof RunCancellationSchema>;
export type NextAction = z.infer<typeof NextActionSchema>;
export type RunState = z.infer<typeof RunStateSchema>;
export type RunWaitingKind = z.infer<typeof RunWaitingKindSchema>;
export type RunWaiting = z.infer<typeof RunWaitingSchema>;
export type Run = z.infer<typeof RunSchema>;
