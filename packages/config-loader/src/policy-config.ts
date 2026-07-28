import { readFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { PolicyConfig } from "@acp/contracts";
import {
  BudgetPolicySchema,
  CollaborationPolicySchema,
  PolicyConfigSchema,
  RiskPolicySchema
} from "@acp/contracts";
import { parsePolicyYaml } from "./parse-policy-yaml.ts";

export function createDefaultPolicyConfig(profileId: string): PolicyConfig {
  return PolicyConfigSchema.parse({
    id: profileId,
    review: {
      requireStructuredVerdict: true,
      minEvidenceLevel: "partial",
      allowApproveWithNotes: true,
      autoApproveMaxSeverity: "low",
      blockOnSeverities: ["high", "critical"],
      blockOnVerdicts: ["reject", "insufficient_evidence", "escalate"]
    },
    risk: RiskPolicySchema.parse({}),
    collaboration: CollaborationPolicySchema.parse({}),
    budget: BudgetPolicySchema.parse({}),
    actions: {}
  });
}

export function resolvePolicyConfigPath(profileId: string, cwd = process.cwd()): string {
  return resolve(cwd, "config", "policies", `${profileId}.yaml`);
}

function mapParsedPolicy(profileId: string, parsed: Record<string, unknown>): PolicyConfig {
  const policyMeta = (parsed.policy as Record<string, unknown> | undefined) ?? {};
  const review = (parsed.review as Record<string, unknown> | undefined) ?? {};
  const confidence = parsed.confidence as Record<string, unknown> | undefined;
  const remediation = parsed.remediation as Record<string, unknown> | undefined;
  const validation = parsed.validation as Record<string, unknown> | undefined;
  const risk = parsed.risk as Record<string, unknown> | undefined;
  const collaboration = parsed.collaboration as Record<string, unknown> | undefined;
  const budget = parsed.budget as Record<string, unknown> | undefined;
  const actions = (parsed.actions as Record<string, string> | undefined) ?? {};

  const id = typeof policyMeta.id === "string" ? policyMeta.id : profileId;
  const description = typeof policyMeta.description === "string" ? policyMeta.description : undefined;

  return PolicyConfigSchema.parse({
    id,
    description,
    review: {
      requireStructuredVerdict: review.requireStructuredVerdict ?? true,
      minEvidenceLevel: review.minEvidenceLevel ?? "partial",
      allowApproveWithNotes: review.allowApproveWithNotes ?? true,
      autoApproveMaxSeverity: review.autoApproveMaxSeverity ?? "low",
      blockOnSeverities: Array.isArray(review.blockOnSeverities) ? review.blockOnSeverities : ["high", "critical"],
      blockOnVerdicts: Array.isArray(review.blockOnVerdicts)
        ? review.blockOnVerdicts
        : ["reject", "insufficient_evidence", "escalate"]
    },
    confidence: confidence
      ? {
          minimumForAutoApproval: confidence.minimumForAutoApproval ?? "medium",
          minimumForRemediationDecision: confidence.minimumForRemediationDecision
        }
      : undefined,
    remediation: remediation
      ? {
          enabled: remediation.enabled ?? true,
          maxCycles: remediation.maxCycles ?? 3,
          requireExplicitBlockingIssues: remediation.requireExplicitBlockingIssues ?? true,
          commentStyle: typeof remediation.commentStyle === "string" ? remediation.commentStyle : undefined
        }
      : undefined,
    validation: validation
      ? {
          requireChecksSummary: validation.requireChecksSummary ?? false,
          blockOnFailedGitHubChecks: validation.blockOnFailedGitHubChecks ?? true,
          requiredGitHubChecks: Array.isArray(validation.requiredGitHubChecks)
            ? validation.requiredGitHubChecks.filter((entry): entry is string => typeof entry === "string")
            : []
        }
      : undefined,
    risk: RiskPolicySchema.parse(risk ?? {}),
    collaboration: CollaborationPolicySchema.parse(collaboration ?? {}),
    budget: BudgetPolicySchema.parse(budget ?? {}),
    actions
  });
}

export function resolvePolicyConfig(profileId: string, cwd = process.cwd()): PolicyConfig {
  const policyPath = resolvePolicyConfigPath(profileId, cwd);

  if (!existsSync(policyPath)) {
    return createDefaultPolicyConfig(profileId);
  }

  const raw = readFileSync(policyPath, "utf8");
  const parsed = parsePolicyYaml(raw) as Record<string, unknown>;
  return mapParsedPolicy(profileId, parsed);
}
