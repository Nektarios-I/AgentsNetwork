import { describe, expect, it } from "vitest";
import { checkEnvironment } from "../src/env-check.ts";

describe("env-check", () => {
  it("returns variable presence without secret values", () => {
    const result = checkEnvironment();

    expect(result.exampleFileExists).toBe(true);
    expect(result.variables.length).toBeGreaterThan(0);

    for (const variable of result.variables) {
      expect(variable).toHaveProperty("key");
      expect(variable).toHaveProperty("present");
      expect(variable).toHaveProperty("hasValue");
      expect(Object.keys(variable)).not.toContain("value");
    }
  });
});
