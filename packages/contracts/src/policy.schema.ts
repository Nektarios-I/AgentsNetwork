import { z } from "zod";
import { CollaborationPolicySchema } from "./collaboration.schema.ts";
import { RiskPolicySchema } from "./risk.schema.ts";
import { BudgetPolicySchema } from "./usage.schema.ts";
export const PolicySeverityThresholdSchema = z.enum(["none", "low", "medium", "high", "critical"]);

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

export type PolicySeverityThreshold = z.infer<typeof PolicySeverityThresholdSchema>;
export type PolicyConfig = z.infer<typeof PolicyConfigSchema>;
