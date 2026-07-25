import { describe, expect, it } from "vitest";
import { PolicyConfigSchema, TaskSchema } from "../../packages/contracts/src/index.ts";
import { orchestrateRun } from "../../packages/orchestrator/src/orchestrator.ts";
import {
  empty_collaboration_summary,
  update_collaboration_summary
} from "../../packages/orchestrator/src/collaboration-loop.ts";

const policy = PolicyConfigSchema.parse({
  id: "default-review-policy",
  review: {
    requireStructuredVerdict: true,
    minEvidenceLevel: "partial",
    allowApproveWithNotes: true,
    autoApproveMaxSeverity: "medium",
    blockOnSeverities: [],
    blockOnVerdicts: ["reject"]
  },
  remediation: { enabled: true, maxCycles: 5, requireExplicitBlockingIssues: false },
  collaboration: { max_identical_blocking_cycles: 2 },
  risk: {
    default_tier: "medium",
    floor_tier: "low",
    autonomy: {
      low: { auto_complete: true, require_human_approval: false },
      medium: { auto_complete: true, require_human_approval: false },
      high: { auto_complete: false, require_human_approval: true },
      critical: { auto_complete: false, require_human_approval: true }
    }
  },
  actions: { onApprove: "complete", onRequestChanges: "remediate", onEscalate: "await_human" }
});

describe("autonomy m2 collaboration integration", () => {
  it("escalates repeated identical remediation to await_human", () => {
    const task = TaskSchema.parse({
      id: "t1",
      objective: "fix loop",
      targetRepository: { owner: "o", name: "r" },
      workerAdapterId: "copilot-pr",
      policyProfile: "default-review-policy",
      risk_tier: "medium"
    });

    const review = {
      verdict: "request_changes" as const,
      severity: "medium" as const,
      confidence: "high" as const,
      summary: "still broken",
      reasons: [],
      blockingIssues: ["missing unit tests"],
      nonBlockingIssues: [],
      recommendedActions: ["add unit tests"],
      findings: [],
      needsRemediation: true,
      shouldEscalate: false,
      evidenceReferences: []
    };

    let collaboration = empty_collaboration_summary();
    collaboration = update_collaboration_summary({
      previous: collaboration,
      cycle: 1,
      reason: "reviewer_request_changes",
      decision: review
    });

    const decision = orchestrateRun(
      task,
      {
        id: "r1",
        taskId: "t1",
        adapterId: "copilot-pr",
        state: "running",
        currentAttempt: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        metadata: {}
      },
      {
        id: "e1",
        runId: "r1",
        taskId: "t1",
        adapterId: "copilot-pr",
        level: "sufficient",
        metadata: {},
        diffs: [],
        logs: ["ok"],
        testResults: [],
        artifacts: [],
        references: ["a", "b"],
        collectedAt: new Date().toISOString(),
        completeness: { required: [], present: [], missing: [] }
      },
      review,
      policy,
      collaboration
    );

    expect(decision.non_progress).toBe(true);
    expect(decision.nextAction).toBe("await_human");
    expect(decision.findings.length).toBeGreaterThan(0);
  });
});
