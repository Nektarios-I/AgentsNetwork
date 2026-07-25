import { describe, expect, it } from "vitest";
import { PolicyConfigSchema, TaskSchema } from "@acp/contracts";
import { apply_risk_autonomy } from "../autonomy-resolver.ts";
import { validate_task_risk_tier } from "../risk-policy.ts";

const base_policy = PolicyConfigSchema.parse({
  id: "test-policy",
  review: {
    requireStructuredVerdict: true,
    minEvidenceLevel: "partial",
    allowApproveWithNotes: true,
    autoApproveMaxSeverity: "low",
    blockOnSeverities: [],
    blockOnVerdicts: []
  },
  confidence: { minimumForAutoApproval: "medium" },
  risk: {
    default_tier: "medium",
    floor_tier: "medium",
    autonomy: {
      low: { auto_complete: true, require_human_approval: false },
      medium: { auto_complete: true, require_human_approval: false },
      high: { auto_complete: false, require_human_approval: true },
      critical: { auto_complete: false, require_human_approval: true }
    }
  },
  actions: {}
});

describe("risk autonomy policy", () => {
  it("rejects risk_tier below floor without override", () => {
    const task = TaskSchema.parse({
      id: "t1",
      objective: "x",
      targetRepository: { owner: "o", name: "r" },
      workerAdapterId: "copilot-pr",
      policyProfile: "test-policy",
      risk_tier: "low"
    });
    const result = validate_task_risk_tier(task, base_policy);
    expect(result.ok).toBe(false);
  });

  it("maps high-risk complete to await_approval", () => {
    const task = TaskSchema.parse({
      id: "t1",
      objective: "x",
      targetRepository: { owner: "o", name: "r" },
      workerAdapterId: "copilot-pr",
      policyProfile: "test-policy",
      risk_tier: "high"
    });
    const result = apply_risk_autonomy(
      "complete",
      task,
      {
        verdict: "approve",
        severity: "none",
        confidence: "high",
        summary: "ok",
        reasons: [],
        blockingIssues: [],
        nonBlockingIssues: [],
        recommendedActions: [],
        needsRemediation: false,
        shouldEscalate: false,
        evidenceReferences: []
      },
      base_policy
    );
    expect(result.next_action).toBe("await_approval");
  });

  it("maps escalate to await_human", () => {
    const task = TaskSchema.parse({
      id: "t1",
      objective: "x",
      targetRepository: { owner: "o", name: "r" },
      workerAdapterId: "copilot-pr",
      policyProfile: "test-policy",
      risk_tier: "medium"
    });
    const result = apply_risk_autonomy(
      "escalate",
      task,
      {
        verdict: "escalate",
        severity: "high",
        confidence: "low",
        summary: "need human",
        reasons: [],
        blockingIssues: [],
        nonBlockingIssues: [],
        recommendedActions: ["Choose option A"],
        needsRemediation: false,
        shouldEscalate: true,
        evidenceReferences: []
      },
      base_policy
    );
    expect(result.next_action).toBe("await_human");
  });
});
