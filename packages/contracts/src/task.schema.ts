import { z } from "zod";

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
  evidenceRequirements: z.array(z.string().min(1)).default([]),
  instructions: z.string().min(1).optional(),
  constraints: z.array(z.string().min(1)).default([]),
  metadata: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.string().datetime().optional()
});

export type Task = z.infer<typeof TaskSchema>;
