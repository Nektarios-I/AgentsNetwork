import { describe, expect, it } from "vitest";
import { PolicyConfigSchema, type ReviewDecision } from "@acp/contracts";
import {
  apply_non_progress_action,
  detect_non_progress,
  empty_collaboration_summary,
  update_collaboration_summary
} from "../collaboration-loop.ts";
import { evaluate_local_checks } from "../local-checks.ts";
import { normalize_findings } from "../findings.ts";
import { build_compact_review_context } from "../compact-context.ts";

const policy = PolicyConfigSchema.parse({
  id: "p",
  review: {
    requireStructuredVerdict: true,
    minEvidenceLevel: "partial",
    allowApproveWithNotes: true,
    autoApproveMaxSeverity: "low",
    blockOnSeverities: [],
    blockOnVerdicts: []
  },
  collaboration: {
    max_identical_blocking_cycles: 2,
    skip_reviewer_on_local_failures: true,
    compact_review_context: true
  },
  actions: {}
});

function decision(blocking: string[]): ReviewDecision {
  return {
    verdict: "request_changes",
    severity: "medium",
    confidence: "high",
    summary: "needs work",
    reasons: [],
    blockingIssues: blocking,
    nonBlockingIssues: [],
    recommendedActions: blocking,
    findings: [],
    needsRemediation: true,
    shouldEscalate: false,
    evidenceReferences: []
  };
}

describe("collaboration loop hardening", () => {
  it("normalizes blocking issues into findings", () => {
    const findings = normalize_findings(decision(["missing tests"]));
    expect(findings.some((f) => f.classification === "blocker")).toBe(true);
  });

  it("detects non-progress after identical blocking fingerprints", () => {
    let summary = empty_collaboration_summary();
    const first = decision(["missing tests"]);
    summary = update_collaboration_summary({
      previous: summary,
      cycle: 1,
      reason: "reviewer_request_changes",
      decision: first
    });
    const second = decision(["missing tests"]);
    const progress = detect_non_progress(summary, second, policy);
    expect(progress.non_progress).toBe(true);
    expect(apply_non_progress_action("remediate", true)).toBe("await_human");
  });

  // H7: this used to pass a log line and rely on its words. A result now decides.
  it("flags deterministic local check failures", () => {
    const result = evaluate_local_checks({
      id: "e1",
      runId: "r1",
      taskId: "t1",
      adapterId: "a",
      level: "partial",
      metadata: {},
      diffs: [],
      logs: [],
      testResults: [],
      checks: [
        {
          name: "tests",
          command: "npm test",
          status: "failed",
          exit_code: 1,
          duration_ms: 1,
          output: "npm ERR! Test failed",
          truncated: false
        }
      ],
      artifacts: [],
      references: ["adapter:1"],
      collectedAt: new Date().toISOString(),
      completeness: { required: [], present: [], missing: [] }
    });
    expect(result.passed).toBe(false);
    expect(result.failures.length).toBeGreaterThan(0);
  });

  it("builds compact review context with truncation markers when oversized", () => {
    const huge = "x".repeat(5000);
    const context = build_compact_review_context({
      task: {
        id: "t1",
        objective: "obj",
        targetRepository: { owner: "o", name: "r" },
        workerAdapterId: "copilot-pr",
        policyProfile: "p",
        evidenceRequirements: [],
        constraints: [],
        metadata: {}
      },
      evidence: {
        id: "e1",
        runId: "r1",
        taskId: "t1",
        adapterId: "a",
        level: "sufficient",
        metadata: {},
        diffs: [huge],
        logs: [huge],
        testResults: [],
        artifacts: [],
        references: ["ref:1"],
        collectedAt: new Date().toISOString(),
        completeness: { required: [], present: [], missing: [] }
      },
      policy,
      collaboration: empty_collaboration_summary()
    });
    expect(context).toContain("truncated");
    expect(context).toContain("Compact review context");
  });
});
