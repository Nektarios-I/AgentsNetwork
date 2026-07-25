import { describe, expect, it } from "vitest";
import { PolicyConfigSchema, TaskSchema, type EvidenceBundle, type ReviewDecision, type Run } from "../../packages/contracts/src/index.ts";
import { orchestrateRun } from "../../packages/orchestrator/src/orchestrator.ts";

const policy = PolicyConfigSchema.parse({
  id: "default-review-policy",
  review: {
    requireStructuredVerdict: true,
    minEvidenceLevel: "partial",
    allowApproveWithNotes: true,
    autoApproveMaxSeverity: "medium",
    blockOnSeverities: ["critical"],
    blockOnVerdicts: ["reject"]
  },
  confidence: { minimumForAutoApproval: "medium" },
  remediation: { enabled: true, maxCycles: 3, requireExplicitBlockingIssues: false },
  risk: {
    default_tier: "medium",
    floor_tier: "low",
    autonomy: {
      low: { auto_complete: true, require_human_approval: false, max_remediation_cycles: 5 },
      medium: { auto_complete: true, require_human_approval: false, max_remediation_cycles: 3 },
      high: { auto_complete: false, require_human_approval: true, max_remediation_cycles: 2 },
      critical: { auto_complete: false, require_human_approval: true, max_remediation_cycles: 1 }
    }
  },
  actions: {
    onApprove: "complete",
    onRequestChanges: "remediate",
    onEscalate: "await_human",
    onReject: "await_human"
  }
});

function makeEvidence(): EvidenceBundle {
  return {
    id: "ev-1",
    runId: "run-1",
    taskId: "task-1",
    adapterId: "copilot-pr",
    level: "sufficient",
    metadata: {},
    diffs: [],
    logs: ["ok"],
    testResults: [],
    artifacts: [],
    references: ["adapter:1", "external:1"],
    collectedAt: new Date().toISOString(),
    completeness: { required: [], present: ["logs", "references"], missing: [] }
  };
}

function makeRun(): Run {
  return {
    id: "run-1",
    taskId: "task-1",
    adapterId: "copilot-pr",
    state: "running",
    currentAttempt: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    metadata: {}
  };
}

function approveDecision(): ReviewDecision {
  return {
    verdict: "approve",
    severity: "none",
    confidence: "high",
    summary: "Looks good",
    reasons: [],
    blockingIssues: [],
    nonBlockingIssues: [],
    recommendedActions: [],
    needsRemediation: false,
    shouldEscalate: false,
    evidenceReferences: []
  };
}

describe("autonomy m1 orchestrator integration", () => {
  it("auto-completes medium risk approvals", () => {
    const task = TaskSchema.parse({
      id: "task-1",
      objective: "ship docs",
      targetRepository: { owner: "o", name: "r" },
      workerAdapterId: "copilot-pr",
      policyProfile: "default-review-policy",
      risk_tier: "medium"
    });

    const decision = orchestrateRun(task, makeRun(), makeEvidence(), approveDecision(), policy);
    expect(decision.nextAction).toBe("complete");
  });

  it("requires approval for high risk even when review approves", () => {
    const task = TaskSchema.parse({
      id: "task-1",
      objective: "deploy-affecting change",
      targetRepository: { owner: "o", name: "r" },
      workerAdapterId: "copilot-pr",
      policyProfile: "default-review-policy",
      risk_tier: "high"
    });

    const decision = orchestrateRun(task, makeRun(), makeEvidence(), approveDecision(), policy);
    expect(decision.nextAction).toBe("await_approval");
    expect(decision.risk_tier).toBe("high");
  });

  it("maps escalate to await_human", () => {
    const task = TaskSchema.parse({
      id: "task-1",
      objective: "ambiguous",
      targetRepository: { owner: "o", name: "r" },
      workerAdapterId: "copilot-pr",
      policyProfile: "default-review-policy",
      risk_tier: "medium"
    });

    const decision = orchestrateRun(
      task,
      makeRun(),
      makeEvidence(),
      {
        ...approveDecision(),
        verdict: "escalate",
        shouldEscalate: true,
        severity: "high",
        confidence: "low",
        summary: "Need human choice",
        recommendedActions: ["Option A", "Option B"]
      },
      policy
    );
    expect(decision.nextAction).toBe("await_human");
  });
});
