import type { ReviewDecision, ReviewSeverity, ReviewVerdict } from "@acp/contracts";

const verdictAliases: Record<string, ReviewVerdict> = {
  approve: "approve",
  approved: "approve",
  "approve_with_notes": "approve_with_notes",
  "approve with notes": "approve_with_notes",
  "request_changes": "request_changes",
  "request changes": "request_changes",
  "insufficient_evidence": "insufficient_evidence",
  "insufficient evidence": "insufficient_evidence",
  reject: "reject",
  rejected: "reject",
  escalate: "escalate"
};

const severityAliases: Record<string, ReviewSeverity> = {
  none: "none",
  low: "low",
  medium: "medium",
  high: "high",
  critical: "critical"
};

export function normalizeVerdict(input: string): ReviewVerdict {
  return verdictAliases[input.trim().toLowerCase()] ?? "escalate";
}

export function normalizeSeverity(input: string): ReviewSeverity {
  return severityAliases[input.trim().toLowerCase()] ?? "high";
}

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
