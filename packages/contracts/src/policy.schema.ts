import { z } from "zod";
import { CollaborationPolicySchema } from "./collaboration.schema.ts";
import { ReviewVerdictSchema } from "./review.schema.ts";
import { RiskPolicySchema } from "./risk.schema.ts";
import { BudgetPolicySchema } from "./usage.schema.ts";
export const PolicySeverityThresholdSchema = z.enum(["none", "low", "medium", "high", "critical"]);

const PolicyActionSchema = z.enum([
  "complete",
  "remediate",
  "retry",
  "escalate",
  "cancel",
  "await_approval",
  "await_human",
  "collect_more_evidence",
  "human_review"
]);

export const PolicyConfigSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1).optional(),
  review: z.object({
    requireStructuredVerdict: z.boolean().default(true),
    minEvidenceLevel: z.enum(["minimal", "partial", "sufficient", "strong"]),
    allowApproveWithNotes: z.boolean().default(true),
    autoApproveMaxSeverity: PolicySeverityThresholdSchema,
    blockOnSeverities: z.array(PolicySeverityThresholdSchema).default([]),
    blockOnVerdicts: z.array(z.string().min(1)).default([])
  }),
  confidence: z
    .object({
      minimumForAutoApproval: z.enum(["low", "medium", "high"]),
      minimumForRemediationDecision: z.enum(["low", "medium", "high"]).optional()
    })
    .optional(),
  remediation: z
    .object({
      enabled: z.boolean().default(true),
      maxCycles: z.number().int().nonnegative().default(3),
      requireExplicitBlockingIssues: z.boolean().default(true),
      commentStyle: z.string().min(1).optional()
    })
    .optional(),
  validation: z
    .object({
      requireChecksSummary: z.boolean().default(false),
      blockOnFailedGitHubChecks: z.boolean().default(true),
      requiredGitHubChecks: z.array(z.string().min(1)).default([])
    })
    .optional(),
  risk: RiskPolicySchema.optional(),
  collaboration: CollaborationPolicySchema.optional(),
  budget: BudgetPolicySchema.optional(),
  actions: z.record(z.string(), z.string()).default({})
});

const blockOnSeveritiesDefault: z.infer<typeof PolicySeverityThresholdSchema>[] = ["high", "critical"];

/**
 * Shape of a policy YAML file. Strict on purpose: a misspelled setting must be
 * reported, not ignored.
 */
export const PolicyFileSchema = z.strictObject({
  policy: z.strictObject({
    id: z.string().min(1),
    description: z.string().min(1).optional()
  }),
  review: PolicyConfigSchema.shape.review
    .extend({
      minEvidenceLevel: PolicyConfigSchema.shape.review.shape.minEvidenceLevel.default("partial"),
      autoApproveMaxSeverity: PolicySeverityThresholdSchema.default("low"),
      blockOnSeverities: z.array(PolicySeverityThresholdSchema).default(blockOnSeveritiesDefault),
      blockOnVerdicts: z.array(ReviewVerdictSchema).default(["reject", "insufficient_evidence", "escalate"])
    })
    .strict(),
  confidence: PolicyConfigSchema.shape.confidence.unwrap().strict().optional(),
  remediation: PolicyConfigSchema.shape.remediation.unwrap().strict().optional(),
  validation: PolicyConfigSchema.shape.validation.unwrap().strict().optional(),
  risk: RiskPolicySchema.strict().optional(),
  collaboration: CollaborationPolicySchema.strict().optional(),
  budget: BudgetPolicySchema.strict().optional(),
  actions: z
    .strictObject({
      onApprove: PolicyActionSchema.optional(),
      onRequestChanges: PolicyActionSchema.optional(),
      onInsufficientEvidence: PolicyActionSchema.optional(),
      onReject: PolicyActionSchema.optional(),
      onEscalate: PolicyActionSchema.optional()
    })
    .default({})
});

/** The policy a run was evaluated with, recorded on the run. */
export const ActivePolicySchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  digest: z.string().min(1)
});

export type ActivePolicy = z.infer<typeof ActivePolicySchema>;
export type PolicySeverityThreshold = z.infer<typeof PolicySeverityThresholdSchema>;
export type PolicyConfig = z.infer<typeof PolicyConfigSchema>;
