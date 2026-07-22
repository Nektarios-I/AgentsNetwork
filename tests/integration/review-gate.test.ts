import { describe, it, expect } from "vitest";
import { evaluateReviewGate } from "../../packages/orchestrator/src/review-gate";

describe("review gate integration (light)", () => {
  it("blocks approval when evidence level is minimal", () => {
    const result = evaluateReviewGate(
      { level: "minimal" } as any,
      { verdict: "approve" } as any,
      { review: { requireStructuredVerdict: true, minEvidenceLevel: "partial" } } as any
    );
    expect(result.allowed).toBe(false);
  });
});

