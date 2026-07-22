import type { EvidenceBundle, PolicyConfig, ReviewDecision } from "@acp/contracts";
import { shouldEscalateRun } from "./escalation-rules.ts";
import { evaluateBooleanRule, type RuleEvaluation } from "./rule-evaluator.ts";

export interface PolicyEvaluationResult {
  allowed: boolean;
  escalate: boolean;
  reasons: string[];
}

export function evaluatePolicy(
  evidenceBundle: EvidenceBundle,
  reviewDecision: ReviewDecision,
  policy: PolicyConfig
): PolicyEvaluationResult {
  const reasons: string[] = [];

  const reviewAllowed = evaluateBooleanRule(
    reviewDecision.verdict !== "reject" && reviewDecision.verdict !== "insufficient_evidence",
    `Review verdict blocks policy approval: ${reviewDecision.verdict}`
  );

  if (!reviewAllowed.passed && reviewAllowed.reason) {
    reasons.push(reviewAllowed.reason);
  }

  if (evidenceBundle.level === "minimal") {
    reasons.push("Evidence level is below minimum.");
  }

  const escalate = shouldEscalateRun(evidenceBundle, reviewDecision, policy);

  return {
    allowed: reviewAllowed.passed && !escalate,
    escalate,
    reasons
  };
}
