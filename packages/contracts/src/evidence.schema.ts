import { z } from "zod";

export const EvidenceLevelSchema = z.enum(["minimal", "partial", "sufficient", "strong"]);

export const EvidenceBundleSchema = z.object({
  id: z.string().min(1),
  runId: z.string().min(1),
  taskId: z.string().min(1),
  adapterId: z.string().min(1),
  level: EvidenceLevelSchema,
  metadata: z.object({
    repository: z
      .object({
        owner: z.string().min(1),
        name: z.string().min(1),
        ref: z.string().min(1).optional()
      })
      .optional(),
    prUrl: z.string().url().optional(),
    issueUrl: z.string().url().optional()
  }).default({}),
  diffs: z.array(z.string().min(1)).default([]),
  logs: z.array(z.string().min(1)).default([]),
  testResults: z.array(z.string().min(1)).default([]),
  artifacts: z.array(z.string().min(1)).default([]),
  references: z.array(z.string().min(1)).default([]),
  collectedAt: z.string().datetime(),
  completeness: z.object({
    required: z.array(z.string().min(1)).default([]),
    present: z.array(z.string().min(1)).default([]),
    missing: z.array(z.string().min(1)).default([])
  }).default({ required: [], present: [], missing: [] })
});

export type EvidenceLevel = z.infer<typeof EvidenceLevelSchema>;
export type EvidenceBundle = z.infer<typeof EvidenceBundleSchema>;