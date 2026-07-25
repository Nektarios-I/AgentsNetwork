import { z } from "zod";
import { RiskTierSchema } from "./risk.schema.ts";
import { ReviewVerdictSchema, ReviewSeveritySchema } from "./review.schema.ts";

export const ApprovalDecisionOptionSchema = z.enum([
  "approve",
  "reject",
  "approve_with_constraints",
  "request_changes",
  "cancel"
]);

export const ApprovalStatusSchema = z.enum(["pending", "decided", "expired", "invalidated"]);

export const ApprovalConstraintsSchema = z.object({
  narrower_scope: z.string().min(1).optional(),
  budget_cap: z.number().nonnegative().optional(),
  one_iteration_only: z.boolean().optional(),
  read_only_mode: z.boolean().optional(),
  environment: z.string().min(1).optional(),
  confirm_before_external_action: z.boolean().optional(),
  notes: z.string().min(1).optional()
});

export const ActionProposalSchema = z.object({
  action_type: z.string().min(1),
  summary: z.string().min(1),
  details: z.record(z.string(), z.unknown()).default({})
});

export const ApprovalAuditEntrySchema = z.object({
  at: z.string().datetime(),
  actor: z.string().min(1),
  action: z.string().min(1),
  detail: z.record(z.string(), z.unknown()).default({})
});

export const ApprovalRecordSchema = z.object({
  id: z.string().min(1),
  task_id: z.string().min(1),
  run_id: z.string().min(1),
  correlation_id: z.string().min(1).optional(),
  risk_tier: RiskTierSchema,
  action_proposal: ActionProposalSchema,
  evidence_bundle_id: z.string().min(1).optional(),
  evidence_hash: z.string().min(1),
  reviewer_verdict: ReviewVerdictSchema.optional(),
  reviewer_severity: ReviewSeveritySchema.optional(),
  reviewer_rationale: z.string().min(1).optional(),
  requested_human_action: z.string().min(1),
  status: ApprovalStatusSchema.default("pending"),
  decision: ApprovalDecisionOptionSchema.optional(),
  constraints: ApprovalConstraintsSchema.optional(),
  human_comment: z.string().min(1).optional(),
  decided_by: z.string().min(1).optional(),
  created_at: z.string().datetime(),
  decided_at: z.string().datetime().optional(),
  expires_at: z.string().datetime().optional(),
  audit_history: z.array(ApprovalAuditEntrySchema).default([])
});

export const ApprovalDecideRequestSchema = z.object({
  decision: ApprovalDecisionOptionSchema,
  constraints: ApprovalConstraintsSchema.optional(),
  comment: z.string().min(1).optional(),
  decided_by: z.string().min(1).default("human")
});

export type ApprovalDecisionOption = z.infer<typeof ApprovalDecisionOptionSchema>;
export type ApprovalStatus = z.infer<typeof ApprovalStatusSchema>;
export type ApprovalConstraints = z.infer<typeof ApprovalConstraintsSchema>;
export type ActionProposal = z.infer<typeof ActionProposalSchema>;
export type ApprovalAuditEntry = z.infer<typeof ApprovalAuditEntrySchema>;
export type ApprovalRecord = z.infer<typeof ApprovalRecordSchema>;
export type ApprovalDecideRequest = z.infer<typeof ApprovalDecideRequestSchema>;
