import { describe, expect, it } from "vitest";
import type { EvidenceBundle, PolicyConfig, ReviewDecision, Run, Task } from "../../packages/contracts/src/index.ts";
import { resolvePolicyConfig } from "../../packages/config-loader/src/index.ts";
import { orchestrateRun, should_reevaluate_checks } from "../../packages/orchestrator/src/index.ts";

const now = new Date().toISOString();

const task: Task = {
  id: "task-1",
  objective: "Add a health endpoint",
  targetRepository: { owner: "acme", name: "demo" },
  workerAdapterId: "cursor-agent",
  policyProfile: "default-review-policy",
  risk_tier: "low",
  evidenceRequirements: [],
  constraints: [],
  metadata: {}
};

const run = (metadata: Record<string, unknown> = {}): Run => ({
  id: "run-1",
  taskId: "task-1",
  adapterId: "cursor-agent",
  state: "running",
  currentAttempt: 0,
  createdAt: now,
  updatedAt: now,
  metadata
});

const evidence: EvidenceBundle = {
  id: "evidence-1",
  runId: "run-1",
  taskId: "task-1",
  adapterId: "cursor-agent",
  level: "sufficient",
  metadata: {},
  diffs: ["diff --git a/x b/x"],
  logs: ["done"],
  testResults: ["ok"],
  artifacts: [],
  references: [],
  collectedAt: now,
  completeness: { required: [], present: [], missing: [] }
};

const decision = (verdict: "approve" | "request_changes"): ReviewDecision => ({
  verdict,
  severity: "low",
  confidence: "high",
  summary: verdict,
  reasons: [],
  blockingIssues: verdict === "approve" ? [] : ["Handle the empty case"],
  nonBlockingIssues: [],
  recommendedActions: [],
  findings: [],
  needsRemediation: verdict === "request_changes",
  shouldEscalate: false,
  evidenceReferences: []
});

const check = (status: string, conclusion?: string) => ({
  githubCheckRuns: [{ name: "ci", status, conclusion }]
});

describe("GitHub checks and local runs (H3)", () => {
  const withChecks: PolicyConfig = resolvePolicyConfig("default-review-policy");

  it("does not require GitHub checks in the default local policy", () => {
    expect(resolvePolicyConfig("local-dev-policy").validation?.requireChecksSummary).toBe(false);
  });

  it("waits for checks instead of asking a human", () => {
    const result = orchestrateRun(task, run(), evidence, decision("approve"), withChecks);
    expect(result.nextAction).toBe("await_checks");
  });

  it("completes once the checks have passed", () => {
    const result = orchestrateRun(task, run(check("completed", "success")), evidence, decision("approve"), withChecks);
    expect(result.nextAction).toBe("complete");
  });

  it("asks a human when a check failed", () => {
    const result = orchestrateRun(task, run(check("completed", "failure")), evidence, decision("approve"), withChecks);
    expect(result.nextAction).toBe("await_human");
  });

  it("sends requested changes to the worker without waiting for checks", () => {
    const result = orchestrateRun(task, run(), evidence, decision("request_changes"), withChecks);
    expect(result.nextAction).toBe("remediate");
  });

  it("restarts evaluation only when a waiting run has its final checks", () => {
    expect(should_reevaluate_checks("await_checks", run(check("completed", "success")), withChecks)).toBe(true);
    expect(should_reevaluate_checks("await_checks", run(check("completed", "failure")), withChecks)).toBe(true);
    expect(should_reevaluate_checks("await_checks", run(check("in_progress")), withChecks)).toBe(false);
    expect(should_reevaluate_checks("complete", run(check("completed", "success")), withChecks)).toBe(false);
  });
});
