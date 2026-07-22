import type { EvidenceBundle, PolicyConfig, ReviewDecision } from "@acp/contracts";
import { meetsMinEvidenceLevel } from "./evidence-level.ts";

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

  if (!meetsMinEvidenceLevel(evidenceBundle.level, policy.review.minEvidenceLevel)) {
    return {
      allowed: false,
      reason: `Evidence level "${evidenceBundle.level}" is below policy minimum "${policy.review.minEvidenceLevel}".`
    };
  }

  if (!policy.review.requireStructuredVerdict) {
    return { allowed: false, reason: "Policy requires structured verdict handling." };
  }

  if (policy.review.blockOnVerdicts.includes(decision.verdict)) {
    return { allowed: false, reason: `Review verdict blocks approval: ${decision.verdict}` };
  }

  if (decision.verdict === "insufficient_evidence" || decision.verdict === "reject") {
    return { allowed: false, reason: `Review verdict blocks approval: ${decision.verdict}` };
  }

  if (policy.review.blockOnSeverities.includes(decision.severity)) {
    return { allowed: false, reason: `Blocking severity detected: ${decision.severity}` };
  }

  if (
    policy.remediation?.requireExplicitBlockingIssues &&
    (decision.needsRemediation || decision.verdict === "request_changes") &&
    (!decision.blockingIssues || decision.blockingIssues.length === 0)
  ) {
    return {
      allowed: false,
      reason: "Policy requires explicit blocking issues before remediation can proceed."
    };
  }

  return { allowed: true };
}
