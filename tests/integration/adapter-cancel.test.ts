import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ExecutionContext } from "../../packages/contracts/src/index.ts";
import { ScaffoldCliAdapter } from "../../packages/adapter-sdk/src/index.ts";
import { CopilotPrAdapter } from "../../packages/adapter-copilot-pr/src/copilot-pr.adapter.ts";

const context: ExecutionContext = {
  taskId: "task-1",
  runId: "run-1",
  adapterId: "aider",
  repository: { owner: "acme", name: "demo" },
  workingDirectory: "/workspace",
  environment: { objective: "Do it" },
  evidenceRequirements: []
};

describe("cancelling a worker", () => {
  it("copilot says that ACP cannot stop its work", async () => {
    const adapter = new CopilotPrAdapter({ mode: "stub" } as never);
    const result = await adapter.cancel("x");
    expect(result.stopped).toBe(false);
    expect(result.message).toContain("GitHub");
  });

  it("a command-line worker is stopped, and an unknown one is reported", async () => {
    const adapter = new ScaffoldCliAdapter({
      adapterId: "aider",
      mode: "live",
      command: "node",
      workspaceRoot: ".",
      artifactRoot: mkdtempSync(join(tmpdir(), "acp-cancel-")),
      manifest: {} as never,
      buildArgs: () => ["-e", '"setTimeout(()=>{},20000)"']
    });
    const { adapterRunId } = await adapter.submitTask(context);
    expect(await adapter.cancel(adapterRunId)).toMatchObject({ stopped: true });
    expect((await adapter.getStatus(adapterRunId)).state).toBe("cancelled");
    expect((await adapter.cancel("unknown")).stopped).toBe(false);
  }, 20_000);
});
