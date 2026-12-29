import type { EvidenceBundle, PolicyConfig, ReviewDecision } from "@acp/contracts";
import type { ReviewGateResult } from "./review-gate.ts";

export interface CompletionGateResult extends ReviewGateResult {
  /** The work may be complete, but a person has to confirm it. */
  needs_approval?: boolean;
}

/** An approval is not enough: the worker must have finished and the tests must have passed. */
export function evaluateCompletionGate(evidence: EvidenceBundle): CompletionGateResult {
  if (evidence.worker_state && evidence.worker_state !== "completed") {
    return { allowed: false, reason: `The worker did not finish successfully (${evidence.worker_state}).` };
  }

  if (evidence.collection === "none") {
    return { allowed: false, reason: "The change itself was not available to the reviewer." };
  }

  if (evidence.collection) {
    const checks = evidence.checks ?? [];
    // That protected files are unchanged says nothing about whether the change works.
    if (!checks.some(({ exit_code }) => exit_code !== undefined)) {
      return { allowed: false, reason: "No local tests ran. Set ACP_TEST_COMMAND to the project's test command." };
    }

    const unsuccessful = checks.find((check) => check.status !== "passed");
    if (unsuccessful) {
      return { allowed: false, reason: `Local check "${unsuccessful.command}" ${unsuccessful.status.replace("_", " ")}.` };
    }
  }

  if (evidence.review_truncated) {
    return {
      allowed: false,
      needs_approval: true,
      reason: "The change was too large to show the reviewer in full, so a person must confirm it."
    };
  }

  return { allowed: true };
}

const CONFIDENCE_RANK = { low: 0, medium: 1, high: 2 } as const;

/** Severity does not block a fix; it only blocks approval. */
export function evaluateRemediationGate(
  evidence: EvidenceBundle,
  decision: ReviewDecision,
  policy: PolicyConfig
): ReviewGateResult {
  if (evidence.level === "minimal") {
    return { allowed: false, reason: "Evidence level is below the minimum threshold." };
  }

  if (policy.remediation?.requireExplicitBlockingIssues && decision.blockingIssues.length === 0) {
    return { allowed: false, reason: "Policy requires explicit blocking issues before remediation can proceed." };
  }

  const minimum = policy.confidence?.minimumForRemediationDecision;
  if (minimum && CONFIDENCE_RANK[decision.confidence] < CONFIDENCE_RANK[minimum]) {
    return {
      allowed: false,
      reason: `Review confidence "${decision.confidence}" is below minimumForRemediationDecision "${minimum}".`
    };
  }

  return { allowed: true };
}
