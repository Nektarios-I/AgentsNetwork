import { z } from "zod";
import { RiskTierSchema } from "./risk.schema.ts";

export const TaskSchema = z.object({
  id: z.string(),
  objective: z.string().min(1),
  targetRepository: z.object({
    owner: z.string().min(1),
    name: z.string().min(1),
    ref: z.string().min(1).optional()
  }),
  workerAdapterId: z.string().min(1),
  policyProfile: z.string().min(1),
  reviewerProfile: z.string().min(1).optional(),
  // Optional for backward-compatible Task literals. Intake/policy resolve default to medium.
  risk_tier: RiskTierSchema.optional(),
  risk_override_approval_id: z.string().min(1).optional(),
  evidenceRequirements: z.array(z.string().min(1)).default([]),
  instructions: z.string().min(1).optional(),
  /** Commands of the user that decide whether the work is accepted. ACP runs them after the worker. */
  acceptance_commands: z.array(z.string().min(1)).optional(),
  /** Files or folders the worker must not change. */
  protected_paths: z.array(z.string().min(1)).optional(),
  /** Completed work becomes a pull request, which only a person merges. */
  deliver_as: z.enum(["pull_request"]).optional(),
  constraints: z.array(z.string().min(1)).default([]),
  metadata: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.string().datetime().optional()
});

export type Task = z.infer<typeof TaskSchema>;
