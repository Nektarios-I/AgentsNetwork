import { describe, it, expect } from "vitest";
import { buildAdapterEvidenceBundle } from "../../packages/evidence/src/adapter-evidence-builder";
import { orchestrateRun } from "../../packages/orchestrator/src/orchestrator";

describe("copilot-pr vertical slice integration (light)", () => {
  it("builds adapter evidence and runs orchestrator to produce a decision", () => {
    const submission = {
      adapterRunId: "copilot-run-1",
      externalIds: { internal_run: "copilot-run-1", github_pr: "pr-1" },
      metadata: {},
      state: "submitted",
      isSynchronous: false
    } as any;

    const status = { state: "submitted", summary: "Adapter trimmed summary" } as any;

    const evidence = buildAdapterEvidenceBundle({
      id: "e-1",
      runId: "r-1",
      taskId: "t-1",
      adapterId: "copilot-pr",
      repository: { owner: "o", name: "n" } as any,
      collectedAt: new Date().toISOString(),
      submissionResult: submission,
      statusResult: status,
      adapterReferences: ["ref-1"]
    });

    // minimal placeholder run/task/decision/policy to exercise orchestrator
    const task: any = { id: "t-1", evidenceRequirements: [] };
    const run: any = { id: "r-1" };
    const reviewDecision: any = { verdict: "retry", severity: "none", needsRemediation: false, shouldEscalate: false };
    const policy: any = { review: { requireStructuredVerdict: true } };

    const decision = orchestrateRun(task, run, evidence as any, reviewDecision, policy as any);

    expect(decision).toHaveProperty("nextAction");
    expect(typeof decision.nextAction).toBe("string");
  });
});
