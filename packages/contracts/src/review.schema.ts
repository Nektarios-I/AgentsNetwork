import { z } from "zod";

export const ReviewVerdictSchema = z.enum([
  "approve",
  "approve_with_notes",
  "request_changes",
  "insufficient_evidence",
  "reject",
  "escalate"
]);

export const ReviewSeveritySchema = z.enum(["none", "low", "medium", "high", "critical"]);

export const FindingClassificationSchema = z.enum([
  "blocker",
  "required_change",
  "optional_improvement",
  "question_for_human",
  "accepted"
]);

export const ReviewFindingSchema = z.object({
  id: z.string().min(1),
  classification: FindingClassificationSchema,
  summary: z.string().min(1),
  file: z.string().min(1).optional(),
  line: z.number().optional(),
  recommendation: z.string().min(1).optional(),
  evidence_refs: z.array(z.string().min(1)).default([]),
  resolved: z.boolean().default(false)
});

/**
 * What a review provider must answer. Every field is required, with null for "does
 * not apply", because providers with strict schemas do not support optional fields.
 */
export const ReviewerVerdictSchema = z
  .object({
    verdict: ReviewVerdictSchema,
    severity: ReviewSeveritySchema,
    confidence: z.enum(["low", "medium", "high"]),
    summary: z.string().min(1),
    findings: z.array(
      z.object({
        classification: FindingClassificationSchema,
        summary: z.string().min(1),
        file: z.string().nullable(),
        line: z.number().nullable(),
        recommendation: z.string().nullable()
      })
    )
  })
  .superRefine((value, context) => {
    const must_change = value.findings.some(
      ({ classification }) => classification === "blocker" || classification === "required_change"
    );
    if (value.verdict === "request_changes" && !must_change) {
      context.addIssue({
        code: "custom",
        path: ["findings"],
        message: "request_changes needs at least one blocker or required_change finding"
      });
    }
    if ((value.verdict === "approve" || value.verdict === "approve_with_notes") && must_change) {
      context.addIssue({
        code: "custom",
        path: ["verdict"],
        message: "cannot approve while a blocker or required_change finding is open"
      });
    }
  });

export const ReviewDecisionSchema = z.object({
  verdict: ReviewVerdictSchema,
  severity: ReviewSeveritySchema,
  confidence: z.enum(["low", "medium", "high"]),
  summary: z.string().min(1),
  reasons: z.array(z.string().min(1)).default([]),
  blockingIssues: z.array(z.string().min(1)).default([]),
  nonBlockingIssues: z.array(z.string().min(1)).default([]),
  recommendedActions: z.array(z.string().min(1)).default([]),
  findings: z.array(ReviewFindingSchema).default([]),
  needsRemediation: z.boolean(),
  shouldEscalate: z.boolean(),
  evidenceReferences: z.array(z.string().min(1)).default([]),
  createdAt: z.string().datetime().optional()
});

export const ReviewRequestSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  runId: z.string().min(1),
  policyProfile: z.string().min(1),
  reviewerProfile: z.string().min(1).optional(),
  evidenceBundleId: z.string().min(1),
  summary: z.string().min(1),
  objective: z.string().min(1).optional(),
  instructions: z.string().min(1).optional(),
  /** Answers of the user to earlier questions about this run. */
  human_answers: z.string().min(1).optional(),
  compact_context: z.string().min(1).optional(),
  collaboration_cycle: z.number().int().nonnegative().optional(),
  createdAt: z.string().datetime()
});

export type ReviewerVerdict = z.infer<typeof ReviewerVerdictSchema>;
export type ReviewVerdict = z.infer<typeof ReviewVerdictSchema>;
export type ReviewSeverity = z.infer<typeof ReviewSeveritySchema>;
export type FindingClassification = z.infer<typeof FindingClassificationSchema>;
export type ReviewFinding = z.infer<typeof ReviewFindingSchema>;
export type ReviewDecision = z.infer<typeof ReviewDecisionSchema>;
export type ReviewRequest = z.infer<typeof ReviewRequestSchema>;
