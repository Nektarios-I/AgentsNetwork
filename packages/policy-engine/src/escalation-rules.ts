import type { EvidenceBundle, PolicyConfig, ReviewDecision } from "@acp/contracts";

export function shouldEscalateRun(
  evidenceBundle: EvidenceBundle,
  reviewDecision: ReviewDecision,
  policy: PolicyConfig
): boolean {
  if (reviewDecision.shouldEscalate) {
    return true;
  }

  if (reviewDecision.verdict === "escalate") {
    return true;
  }

  if (evidenceBundle.level === "minimal") {
    return true;
  }

  if (policy.review.blockOnSeverities.includes(reviewDecision.severity)) {
    return true;
  }

  return false;
}
