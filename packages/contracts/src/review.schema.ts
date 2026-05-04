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

export const ReviewDecisionSchema = z.object({
  verdict: ReviewVerdictSchema,
  severity: ReviewSeveritySchema,
  confidence: z.enum(["low", "medium", "high"]),
  summary: z.string().min(1),
  reasons: z.array(z.string().min(1)).default([]),
  blockingIssues: z.array(z.string().min(1)).default([]),
  nonBlockingIssues: z.array(z.string().min(1)).default([]),
  recommendedActions: z.array(z.string().min(1)).default([]),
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
  createdAt: z.string().datetime()
});

export type ReviewVerdict = z.infer<typeof ReviewVerdictSchema>;
export type ReviewSeverity = z.infer<typeof ReviewSeveritySchema>;
export type ReviewDecision = z.infer<typeof ReviewDecisionSchema>;
export type ReviewRequest = z.infer<typeof ReviewRequestSchema>;