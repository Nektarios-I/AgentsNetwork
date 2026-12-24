import { describe, expect, it } from "vitest";
import type { EvidenceBundle, ReviewDecision, Run, Task } from "../../packages/contracts/src/index.ts";
import { resolvePolicyConfig } from "../../packages/config-loader/src/index.ts";
import { evaluate_local_checks, orchestrateRun } from "../../packages/orchestrator/src/index.ts";

const now = new Date().toISOString();
const policy = resolvePolicyConfig("local-dev-policy");
const strict = resolvePolicyConfig("strict-review-policy");

const task: Task = {
  id: "task-1",
  objective: "Handle empty input",
  targetRepository: { owner: "acme", name: "demo" },
  workerAdapterId: "cursor-agent",
  policyProfile: "local-dev-policy",
  risk_tier: "low",
  evidenceRequirements: [],
  constraints: [],
  metadata: {}
};

const run: Run = {
  id: "run-1",
  taskId: "task-1",
  adapterId: "cursor-agent",
  state: "running",
  currentAttempt: 0,
  createdAt: now,
  updatedAt: now,
  metadata: {}
};

const check = (status: "passed" | "failed" | "timed_out", output = "") => ({
  name: "tests",
  command: "npm test",
  status,
  exit_code: status === "passed" ? 0 : 1,
  duration_ms: 5,
  output,
  truncated: false
});

const evidence = (overrides: Partial<EvidenceBundle> = {}): EvidenceBundle => ({
  id: "evidence-1",
  runId: "run-1",
  taskId: "task-1",
  adapterId: "cursor-agent",
  level: "strong",
  metadata: {},
  diffs: ["diff --git a/x b/x"],
  logs: [],
  testResults: [],
  artifacts: [],
  references: ["cursor:1"],
  collectedAt: now,
  completeness: { required: [], present: [], missing: [] },
  worker_state: "completed",
  collection: "workspace",
  checks: [check("passed")],
  ...overrides
});

const decision = (overrides: Partial<ReviewDecision> = {}): ReviewDecision => ({
  verdict: "approve",
  severity: "none",
  confidence: "high",
  summary: "Looks right",
  reasons: [],
  blockingIssues: [],
  nonBlockingIssues: [],
  recommendedActions: [],
  findings: [],
  needsRemediation: false,
  shouldEscalate: false,
  evidenceReferences: [],
  ...overrides
});

const requestChanges = (overrides: Partial<ReviewDecision> = {}) =>
  decision({
    verdict: "request_changes",
    severity: "high",
    summary: "Empty input still crashes",
    blockingIssues: ["Handle empty input"],
    needsRemediation: true,
    ...overrides
  });

const next = (bundle: EvidenceBundle, review: ReviewDecision, used = policy) =>
  orchestrateRun(task, run, bundle, review, used).nextAction;

describe("a local run completes only with a finished worker, passing tests and an approval", () => {
  it("completes when all three hold", () => {
    expect(next(evidence(), decision())).toBe("complete");
  });

  it.each(["failed", "cancelled", "running"] as const)("does not complete when the worker is %s (C7)", (worker_state) => {
    expect(next(evidence({ worker_state }), decision())).toBe("await_human");
  });

  it.each(["failed", "timed_out"] as const)("does not complete when the tests %s", (status) => {
    expect(next(evidence({ checks: [check(status)] }), decision())).toBe("await_human");
  });

  it("does not complete when no tests ran", () => {
    expect(next(evidence({ checks: [] }), decision())).toBe("await_human");
  });

  it("does not complete when the reviewer could not see the change (C4)", () => {
    expect(next(evidence({ collection: "none", checks: undefined }), decision())).toBe("await_human");
  });

  it("asks for approval when the reviewer saw only part of the diff", () => {
    expect(next(evidence({ review_truncated: true }), decision())).toBe("await_approval");
  });

  it("honours allowApproveWithNotes: false", () => {
    const passedChecks: Run = {
      ...run,
      metadata: { githubCheckRuns: ["ci", "lint"].map((name) => ({ name, status: "completed", conclusion: "success" })) }
    };
    const result = orchestrateRun(task, passedChecks, evidence(), decision({ verdict: "approve_with_notes" }), strict);
    expect(result.nextAction).toBe("await_human");
  });
});

describe("request_changes starts the fix loop (C3)", () => {
  it.each(["low", "medium", "high", "critical"] as const)("remediates at %s severity", (severity) => {
    expect(next(evidence(), requestChanges({ severity }))).toBe("remediate");
  });

  it("remediates under the strict policy, whose block list only concerns approval", () => {
    expect(next(evidence(), requestChanges(), strict)).toBe("remediate");
  });

  it("asks a human when the reviewer is not confident enough for the policy", () => {
    expect(next(evidence(), requestChanges({ confidence: "low" }), strict)).toBe("await_human");
  });

  it("never leaves a run waiting for work that nobody queued", () => {
    expect(next(evidence(), decision({ verdict: "insufficient_evidence", severity: "low" }))).toBe("await_human");
  });
});

describe("local checks use results, not words (H7)", () => {
  it("passes output that merely mentions errors", () => {
    const logs = ["Added error handling; 0 failed, FAIL-safe defaults"];
    const checks = [check("passed", "12 passed, 0 failed\nTypeError is now handled")];
    expect(evaluate_local_checks(evidence({ logs, checks })).passed).toBe(true);
  });

  it("fails on the exit code even when the output looks fine", () => {
    const result = evaluate_local_checks(evidence({ checks: [check("failed", "all good")] }));
    expect(result.passed).toBe(false);
    expect(result.failures[0]).toContain("npm test");
  });
});
