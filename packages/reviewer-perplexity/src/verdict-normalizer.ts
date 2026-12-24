import type { ReviewDecision } from "@acp/contracts";

/** Fills the fields that decisions made inside ACP leave out. Provider answers are validated instead. */
export function normalizeDecision(partial: Partial<ReviewDecision> & { summary?: string }): ReviewDecision {
  const verdict = partial.verdict ? partial.verdict : "escalate";
  const severity = partial.severity ? partial.severity : "high";

  return {
    verdict,
    severity,
    confidence: partial.confidence ?? "medium",
    summary: partial.summary ?? "No summary provided.",
    reasons: partial.reasons ?? [],
    blockingIssues: partial.blockingIssues ?? [],
    nonBlockingIssues: partial.nonBlockingIssues ?? [],
    recommendedActions: partial.recommendedActions ?? [],
    findings: partial.findings ?? [],
    needsRemediation: partial.needsRemediation ?? verdict === "request_changes",
    shouldEscalate: partial.shouldEscalate ?? verdict === "escalate",
    evidenceReferences: partial.evidenceReferences ?? []
  };
}
