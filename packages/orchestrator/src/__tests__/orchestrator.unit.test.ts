import { describe, it, expect } from "vitest";
import { evaluateReviewGate } from "../review-gate";
import { resolveNextAction } from "../next-action-resolver";

describe("orchestrator review gate and next-action", () => {
  it("blocks when evidence level is minimal", () => {
    const gate = evaluateReviewGate(
      { level: "minimal" } as any,
      { verdict: "approve" } as any,
      { review: { requireStructuredVerdict: true, minEvidenceLevel: "partial" } } as any
    );
    expect(gate.allowed).toBe(false);
  });

  it("allows when evidence level is partial and decision approves", () => {
    const gate = evaluateReviewGate(
      { level: "partial" } as any,
      { verdict: "approve", severity: "none" } as any,
      { review: { requireStructuredVerdict: true, minEvidenceLevel: "partial", blockOnSeverities: [], blockOnVerdicts: [] } } as any
    );
    expect(gate.allowed).toBe(true);
  });

  it("resolves await_human when verdict requests escalation", () => {
    const next = resolveNextAction({ verdict: "escalate", shouldEscalate: true } as any);
    expect(next).toBe("await_human");
  });

  it("resolves remediaton when needsRemediation true", () => {
    const next = resolveNextAction({ verdict: "request_changes", needsRemediation: true } as any);
    expect(next).toBe("remediate");
  });
});
