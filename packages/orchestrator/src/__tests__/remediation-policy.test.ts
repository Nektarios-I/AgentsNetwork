import { describe, expect, it } from "vitest";
import { resolveActionWithRemediationPolicy } from "../remediation-policy";
import { buildRemediationInstructions } from "../remediation-instructions";

describe("remediation policy", () => {
  it("escalates when remediation maxCycles is exceeded", () => {
    const action = resolveActionWithRemediationPolicy(
      "remediate",
      { currentAttempt: 3 } as never,
      { remediation: { enabled: true, maxCycles: 3 } } as never
    );

    expect(action).toBe("escalate");
  });

  it("allows remediate when under maxCycles", () => {
    const action = resolveActionWithRemediationPolicy(
      "remediate",
      { currentAttempt: 1 } as never,
      { remediation: { enabled: true, maxCycles: 3 } } as never
    );

    expect(action).toBe("remediate");
  });

  it("builds structured remediation instructions", () => {
    const instructions = buildRemediationInstructions({
      summary: "Please add tests",
      blockingIssues: ["No unit tests"],
      recommendedActions: ["Run pnpm test"],
      reasons: [],
      nonBlockingIssues: [],
      evidenceReferences: []
    } as never);

    expect(instructions).toContain("Remediation requested");
    expect(instructions).toContain("No unit tests");
    expect(instructions).toContain("Run pnpm test");
  });
});
