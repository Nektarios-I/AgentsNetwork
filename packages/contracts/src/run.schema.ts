import { z } from "zod";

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
  "approved",
  "completed",
  "failed",
  "cancelled",
  "escalated"
]);

export const RunSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  adapterId: z.string().min(1),
  state: RunStateSchema,
  externalRunId: z.string().min(1).optional(),
  currentAttempt: z.number().int().nonnegative().default(0),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  metadata: z.record(z.string(), z.unknown()).default({})
});

export type RunState = z.infer<typeof RunStateSchema>;
export type Run = z.infer<typeof RunSchema>;