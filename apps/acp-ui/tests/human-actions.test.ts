import { describe, expect, it } from "vitest";
import { loadHumanActions } from "../src/human-actions.ts";

describe("human-actions", () => {
  it("loads sections from HUMAN_ACTIONS.md", () => {
    const result = loadHumanActions();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.sections.length).toBeGreaterThan(0);
      expect(result.sections.some((s) => s.items.length > 0)).toBe(true);
    }
  });
});
