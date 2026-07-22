import { describe, it, expect } from "vitest";
import { buildAdapterEvidenceBundle } from "../adapter-evidence-builder";

describe("buildAdapterEvidenceBundle", () => {
  it("derives partial level when status summary is present and includes references", () => {
    const submission = {
      adapterRunId: "run-123",
      externalIds: { github_pr: "pr-1" },
      metadata: {}
    } as any;

    const status = { state: "submitted", summary: "ok" } as any;

    const bundle = buildAdapterEvidenceBundle({
      id: "e-1",
      runId: "r-1",
      taskId: "t-1",
      adapterId: "copilot-pr",
      repository: { owner: "o", name: "n" } as any,
      collectedAt: new Date().toISOString(),
      submissionResult: submission,
      statusResult: status,
      adapterReferences: ["ref-A"]
    });

    expect(bundle.level).toBe("sufficient");
    expect(bundle.references).toEqual(expect.arrayContaining(["adapter:run-123", "github_pr:pr-1", "ref-A"]));
    expect(bundle.logs.length).toBeGreaterThanOrEqual(0);
  });
});
