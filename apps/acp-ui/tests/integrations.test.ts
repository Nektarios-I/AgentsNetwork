import { describe, expect, it } from "vitest";
import { getIntegrationStatus, extractRunIntegrationModes } from "../src/integrations.ts";

describe("integrations", () => {
  it("returns integration modes from env presence", () => {
    const statuses = getIntegrationStatus();
    expect(statuses.length).toBe(3);
    expect(statuses.every((s) => s.mode === "live" || s.mode === "stub")).toBe(true);
  });

  it("extracts integration modes from run metadata", () => {
    const modes = extractRunIntegrationModes({
      metadata: { integrationModes: { github: "stub", perplexity: "live" } }
    });
    expect(modes).toEqual({ github: "stub", perplexity: "live" });
  });
});
