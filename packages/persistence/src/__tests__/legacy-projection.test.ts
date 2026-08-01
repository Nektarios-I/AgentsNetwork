import { describe, expect, it } from "vitest";
import {
  normalize_legacy_projection,
  resolve_legacy_risk_tier,
  summarize_projection
} from "../legacy-projection";

describe("legacy projection migration", () => {
  it("defaults missing risk_tier to medium", () => {
    expect(resolve_legacy_risk_tier(undefined, undefined)).toBe("medium");
    expect(resolve_legacy_risk_tier(undefined, "high")).toBe("high");
    expect(resolve_legacy_risk_tier("critical", "low")).toBe("critical");
  });

  it("normalizes projections without mutating stored risk when already set", () => {
    const projection = {
      run: { id: "r1", taskId: "t1", adapterId: "a", state: "queued", risk_tier: "high" },
      adapterRunId: "",
      evidenceBundleId: "",
      evidenceLevel: "minimal",
      nextAction: "retry",
      workerSummary: "",
      events: [],
      updatedAt: new Date().toISOString()
    } as never;

    const normalized = normalize_legacy_projection(projection);
    expect(normalized.run.risk_tier).toBe("high");
    expect(normalized).toBe(projection);
  });

  it("summarizes legacy projections with medium risk_tier", () => {
    const summary = summarize_projection({
      run: {
        id: "r2",
        taskId: "t2",
        adapterId: "copilot-pr",
        state: "completed",
        currentAttempt: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        metadata: {}
      },
      adapterRunId: "a",
      evidenceBundleId: "e",
      evidenceLevel: "partial",
      nextAction: "complete",
      workerSummary: "done",
      events: [],
      updatedAt: new Date().toISOString()
    } as never);

    expect(summary.risk_tier).toBe("medium");
    expect(summary.id).toBe("r2");
  });
});
