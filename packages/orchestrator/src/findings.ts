import type { ReviewDecision, ReviewFinding } from "@acp/contracts";
import { createHash } from "node:crypto";

export function normalize_findings(decision: ReviewDecision): ReviewFinding[] {
  const existing = decision.findings ?? [];
  if (existing.length > 0) {
    return existing.map((finding, index) => ({
      ...finding,
      id: finding.id || `finding-${index + 1}`
    }));
  }

  const findings: ReviewFinding[] = [];
  const blocking = decision.blockingIssues ?? [];
  const non_blocking = decision.nonBlockingIssues ?? [];
  const recommended = decision.recommendedActions ?? [];
  const evidence_refs = decision.evidenceReferences ?? [];

  for (const [index, issue] of blocking.entries()) {
    findings.push({
      id: `blocker-${index + 1}`,
      classification: "blocker",
      summary: issue,
      evidence_refs,
      resolved: false
    });
  }

  for (const [index, issue] of non_blocking.entries()) {
    findings.push({
      id: `optional-${index + 1}`,
      classification: "optional_improvement",
      summary: issue,
      evidence_refs: [],
      resolved: false
    });
  }

  if (decision.shouldEscalate || decision.verdict === "escalate") {
    findings.push({
      id: "question-1",
      classification: "question_for_human",
      summary: decision.summary,
      evidence_refs,
      resolved: false
    });
  }

  if (
    findings.length === 0 &&
    (decision.verdict === "approve" || decision.verdict === "approve_with_notes")
  ) {
    findings.push({
      id: "accepted-1",
      classification: "accepted",
      summary: decision.summary,
      evidence_refs,
      resolved: true
    });
  }

  for (const [index, issue] of recommended.entries()) {
    if (findings.some((finding) => finding.summary === issue)) {
      continue;
    }
    findings.push({
      id: `required-${index + 1}`,
      classification: decision.needsRemediation ? "required_change" : "optional_improvement",
      summary: issue,
      evidence_refs: [],
      resolved: false
    });
  }

  return findings;
}

export function blocking_fingerprint(decision: ReviewDecision): string {
  const findings = normalize_findings(decision)
    .filter((finding) => finding.classification === "blocker" || finding.classification === "required_change")
    // Timings differ between identical test failures.
    .map((finding) => finding.summary.trim().toLowerCase().replace(/\d+(?:\.\d+)?\s*(?:ms|s|seconds?)\b/g, "<time>"))
    .sort();
  const material =
    findings.length > 0
      ? findings.join("|")
      : (decision.blockingIssues ?? []).map((v) => v.trim().toLowerCase()).sort().join("|");
  return createHash("sha256").update(material || decision.verdict).digest("hex").slice(0, 16);
}
