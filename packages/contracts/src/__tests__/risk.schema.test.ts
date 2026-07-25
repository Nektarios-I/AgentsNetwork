import { describe, expect, it } from "vitest";
import { RiskTierSchema, is_risk_tier_below_floor, TaskSchema } from "../index.ts";

describe("risk_tier contracts", () => {
  it("accepts only known risk tiers", () => {
    expect(RiskTierSchema.parse("low")).toBe("low");
    expect(RiskTierSchema.parse("critical")).toBe("critical");
    expect(() => RiskTierSchema.parse("extreme")).toThrow();
  });

  it("allows omitting task risk_tier (resolved to medium by policy intake)", () => {
    const task = TaskSchema.parse({
      id: "t1",
      objective: "demo",
      targetRepository: { owner: "o", name: "r" },
      workerAdapterId: "copilot-pr",
      policyProfile: "default-review-policy"
    });
    expect(task.risk_tier).toBeUndefined();
  });

  it("detects tiers below floor", () => {
    expect(is_risk_tier_below_floor("low", "medium")).toBe(true);
    expect(is_risk_tier_below_floor("high", "medium")).toBe(false);
  });
});
