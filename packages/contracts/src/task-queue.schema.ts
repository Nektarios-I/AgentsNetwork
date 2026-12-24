import { z } from "zod";
import { RiskTierSchema } from "./risk.schema.ts";
import { TaskSchema } from "./task.schema.ts";

/** What the user gives for one task. Unknown fields are errors, so that a typo is not lost. */
export const QueueAddRequestSchema = z.strictObject({
  objective: z.string().trim().min(1),
  /** ACP runs these itself. They are stored before the worker starts. */
  acceptance_commands: z.array(z.string().trim().min(1).max(2_000)).min(1).max(20),
  /** Files or folders the worker must not change, for example the tests that the commands run. */
  protected_paths: z.array(z.string().trim().min(1)).max(50).optional(),
  instructions: z.string().trim().min(1).optional(),
  owner: z.string().trim().min(1),
  repo: z.string().trim().min(1),
  /** Start from this commit or branch instead of the last commit of the workspace. */
  ref: z.string().trim().min(1).optional(),
  /** Id of a queued task that must finish first. This one then starts from its result. */
  after: z.string().trim().min(1).optional(),
  adapter: z.string().trim().min(1).default("cursor-agent"),
  policy: z.string().trim().min(1).default("local-dev-policy"),
  risk_tier: RiskTierSchema.optional()
});

export const QueueEntrySchema = z.object({
  id: z.string().min(1),
  task: TaskSchema,
  after: z.string().min(1).optional(),
  added_at: z.string().datetime(),
  /** Chosen before the run is created, so that a task is never started twice. */
  run_id: z.string().min(1).optional(),
  start_error: z.string().min(1).optional()
});

/** Follows from the run; it is never stored. */
export const QueueStatusSchema = z.enum([
  "waiting",
  "running",
  "needs_me",
  "finished",
  "failed",
  /** The task it depends on failed or was removed. */
  "blocked"
]);

export type QueueAddRequest = z.infer<typeof QueueAddRequestSchema>;
export type QueueEntry = z.infer<typeof QueueEntrySchema>;
export type QueueStatus = z.infer<typeof QueueStatusSchema>;
