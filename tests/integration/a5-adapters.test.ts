import { describe, expect, it } from "vitest";
import { formatCopilotRemediationComment } from "../../packages/adapter-copilot-pr/src/remediation-comment.ts";
import { listSupportedAdapters } from "../../apps/worker/src/adapters/resolve-adapter.ts";

describe("A5 adapters and remediation comments", () => {
  it("lists all registered worker adapters", () => {
    expect(listSupportedAdapters()).toEqual([
      "copilot-pr",
      "cursor-agent",
      "aider",
      "claude-code",
      "gemini-cli",
      "continue"
    ]);
  });

  it("prefixes remediation comments with @copilot", () => {
    const body = formatCopilotRemediationComment("Please add tests.");
    expect(body.startsWith("@copilot")).toBe(true);
    expect(body).toContain("Please add tests.");
  });

  it("does not double-prefix @copilot", () => {
    const body = formatCopilotRemediationComment("@copilot\n\nAlready tagged");
    expect(body).toBe("@copilot\n\nAlready tagged");
  });
});
