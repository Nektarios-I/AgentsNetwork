import type { EvidenceBundle, PolicyConfig, ReviewDecision } from "@acp/contracts";

export interface ReviewGateResult {
  allowed: boolean;
  reason?: string;
}

export function evaluateReviewGate(
  evidenceBundle: EvidenceBundle,
  decision: ReviewDecision,
  policy: PolicyConfig
): ReviewGateResult {
  if (evidenceBundle.level === "minimal") {
    return { allowed: false, reason: "Evidence level is below the minimum threshold." };
  }

  if (!policy.review.requireStructuredVerdict) {
    return { allowed: false, reason: "Policy requires structured verdict handling." };
  }

  if (decision.verdict === "insufficient_evidence" || decision.verdict === "reject") {
    return { allowed: false, reason: `Review verdict blocks approval: ${decision.verdict}` };
  }

  if (decision.severity === "high" || decision.severity === "critical") {
    return { allowed: false, reason: `Blocking severity detected: ${decision.severity}` };
  }

  return { allowed: true };
}
