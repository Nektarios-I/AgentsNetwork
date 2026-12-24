import { z } from "zod";

export const EvidenceLevelSchema = z.enum(["minimal", "partial", "sufficient", "strong"]);

/** Result of one command. The exit code decides the status, never the output text. */
export const CheckResultSchema = z.object({
  name: z.string().min(1),
  command: z.string().min(1),
  status: z.enum(["passed", "failed", "timed_out"]),
  exit_code: z.number().int().optional(),
  duration_ms: z.number().nonnegative(),
  output: z.string().default(""),
  truncated: z.boolean().default(false)
});

export const WorkerStateSchema = z.enum(["completed", "failed", "cancelled", "running"]);

/**
 * How the change was collected: from the local workspace, invented by stub mode, or
 * not at all (remote workers).
 */
export const EvidenceCollectionSchema = z.enum(["workspace", "simulated", "none"]);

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
  worker_state: WorkerStateSchema.optional(),
  collection: EvidenceCollectionSchema.optional(),
  checks: z.array(CheckResultSchema).optional(),
  changed_files: z.array(z.string().min(1)).optional(),
  /** The reviewer was shown only part of the change. */
  review_truncated: z.boolean().optional(),
  collectedAt: z.string().datetime(),
  completeness: z.object({
    required: z.array(z.string().min(1)).default([]),
    present: z.array(z.string().min(1)).default([]),
    missing: z.array(z.string().min(1)).default([])
  }).default({ required: [], present: [], missing: [] })
});

export type CheckResult = z.infer<typeof CheckResultSchema>;
export type WorkerState = z.infer<typeof WorkerStateSchema>;
export type EvidenceCollection = z.infer<typeof EvidenceCollectionSchema>;
export type EvidenceLevel = z.infer<typeof EvidenceLevelSchema>;
export type EvidenceBundle = z.infer<typeof EvidenceBundleSchema>;