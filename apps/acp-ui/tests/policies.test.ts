import { describe, expect, it } from "vitest";
import { listPolicyNames, readPolicyYaml } from "../src/policies.ts";

describe("policies", () => {
  it("lists policy names from config/policies", () => {
    const names = listPolicyNames();
    expect(names).toContain("default-review-policy");
    expect(names.length).toBeGreaterThan(0);
  });

  it("reads policy yaml by name", () => {
    const result = readPolicyYaml("default-review-policy");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.content).toContain("default-review-policy");
    }
  });

  it("rejects invalid policy names", () => {
    const result = readPolicyYaml("../secrets");
    expect(result.ok).toBe(false);
  });
});
