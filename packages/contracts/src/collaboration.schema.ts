import { z } from "zod";
import { ReviewFindingSchema } from "./review.schema.ts";

export const CollaborationCycleReasonSchema = z.enum([
  "initial",
  "remediation",
  "human_resume",
  "local_check_failed",
  "reviewer_request_changes",
  "insufficient_evidence_retry",
  "non_progress_escalation",
  "manual_resume"
]);

export const CollaborationCycleSchema = z.object({
  cycle: z.number().int().nonnegative(),
  reason: CollaborationCycleReasonSchema,
  started_at: z.string().datetime(),
  evidence_hash: z.string().min(1).optional(),
  blocking_fingerprint: z.string().min(1).optional(),
  review_verdict: z.string().min(1).optional(),
  findings: z.array(ReviewFindingSchema).default([]),
  notes: z.string().min(1).optional()
});

export const CollaborationSummarySchema = z.object({
  current_cycle: z.number().int().nonnegative().default(0),
  current_reason: CollaborationCycleReasonSchema.optional(),
  unresolved_findings: z.array(ReviewFindingSchema).default([]),
  accepted_finding_ids: z.array(z.string().min(1)).default([]),
  prior_blocking_fingerprints: z.array(z.string().min(1)).default([]),
  stable_context_refs: z.array(z.string().min(1)).default([]),
  compact_summary: z.string().min(1).optional(),
  identical_blocking_streak: z.number().int().nonnegative().default(0),
  last_local_check: z
    .object({
      passed: z.boolean(),
      failures: z.array(z.string().min(1)).default([]),
      checked_at: z.string().datetime()
    })
    .optional(),
  cycles: z.array(CollaborationCycleSchema).default([])
});

export const CollaborationPolicySchema = z.object({
  max_identical_blocking_cycles: z.number().int().positive().default(2),
  skip_reviewer_on_local_failures: z.boolean().default(true),
  compact_review_context: z.boolean().default(true),
  max_log_chars_in_review_prompt: z.number().int().positive().default(4000),
  max_diff_chars_in_review_prompt: z.number().int().positive().default(8000)
});

export type CollaborationCycleReason = z.infer<typeof CollaborationCycleReasonSchema>;
export type CollaborationCycle = z.infer<typeof CollaborationCycleSchema>;
export type CollaborationSummary = z.infer<typeof CollaborationSummarySchema>;
export type CollaborationPolicy = z.infer<typeof CollaborationPolicySchema>;
