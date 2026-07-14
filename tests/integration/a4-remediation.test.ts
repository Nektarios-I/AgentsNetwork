import { describe, expect, it } from "vitest";
import { resolveStubReviewDecision } from "../../packages/reviewer-perplexity/src/reviewer-factory.ts";

describe("A4 remediation simulation", () => {
  it("returns request_changes on first attempt when reviewSimulation is remediate-once", () => {
    const decision = resolveStubReviewDecision(
      {
        id: "review-1",
        taskId: "task-1",
        runId: "run-1",
        policyProfile: "default-review-policy",
        evidenceBundleId: "evidence-1",
        summary: "review",
        createdAt: new Date().toISOString()
      },
      {
        id: "evidence-1",
        runId: "run-1",
        taskId: "task-1",
        adapterId: "copilot-pr",
        level: "partial",
        collectedAt: new Date().toISOString(),
        diffs: [],
        logs: [],
        testResults: [],
        references: [],
        metadata: {}
      },
      { attempt: 0, taskMetadata: { reviewSimulation: "remediate-once" } }
    );

    expect(decision.verdict).toBe("request_changes");
    expect(decision.needsRemediation).toBe(true);
  });

  it("approves on second attempt for remediate-once simulation", () => {
    const decision = resolveStubReviewDecision(
      {
        id: "review-2",
        taskId: "task-1",
        runId: "run-1",
        policyProfile: "default-review-policy",
        evidenceBundleId: "evidence-2",
        summary: "review",
        createdAt: new Date().toISOString()
      },
      {
        id: "evidence-2",
        runId: "run-1",
        taskId: "task-1",
        adapterId: "copilot-pr",
        level: "partial",
        collectedAt: new Date().toISOString(),
        diffs: [],
        logs: [],
        testResults: [],
        references: [],
        metadata: {}
      },
      { attempt: 1, taskMetadata: { reviewSimulation: "remediate-once" } }
    );

    expect(decision.verdict).toBe("approve_with_notes");
  });
});
