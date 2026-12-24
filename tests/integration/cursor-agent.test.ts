import { describe, expect, it } from "vitest";
import { CursorAgentAdapter } from "../../packages/adapter-cursor-agent/src/cursor-agent.adapter.ts";
import { buildCursorAgentPrompt } from "../../packages/adapter-cursor-agent/src/prompt-builder.ts";
import { resolveIntegrationConfiguration } from "../../packages/config-loader/src/integration-config.ts";
import { listSupportedAdapters } from "../../apps/worker/src/adapters/resolve-adapter.ts";

describe("cursor-agent adapter", () => {
  it("is registered in the worker adapter resolver", () => {
    expect(listSupportedAdapters()).toContain("cursor-agent");
  });

  it("defaults to stub mode without ACP_CURSOR_API_KEY", () => {
    const config = resolveIntegrationConfiguration({
      NODE_ENV: "development",
      ACP_CURSOR_API_KEY: ""
    });

    expect(config.cursor.mode).toBe("stub");
    expect(config.cursor.runtime).toBe("local");
    expect(config.cursor.autoCreatePr).toBe(false);
  });

  it("switches to live mode when ACP_CURSOR_API_KEY is set", () => {
    const config = resolveIntegrationConfiguration({
      NODE_ENV: "development",
      ACP_CURSOR_API_KEY: "cursor_test_key",
      ACP_CURSOR_RUNTIME: "cloud"
    });

    expect(config.cursor.mode).toBe("live");
    expect(config.cursor.runtime).toBe("cloud");
  });

  it("builds a structured prompt from execution context", () => {
    const prompt = buildCursorAgentPrompt({
      taskId: "task-1",
      runId: "run-1",
      adapterId: "cursor-agent",
      repository: { owner: "acme", name: "demo", ref: "main" },
      workingDirectory: "/workspace",
      environment: {
        objective: "Add health endpoint",
        instructions: "Keep the diff small."
      },
      evidenceRequirements: []
    });

    expect(prompt).toContain("Add health endpoint");
    expect(prompt).toContain("acme/demo@main");
    expect(prompt).toContain("ACP run: run-1");
  });

  it("submits stub tasks and records follow-up previews", async () => {
    const adapter = new CursorAgentAdapter({ mode: "stub" });
    const health = await adapter.healthCheck();

    expect(health.healthy).toBe(true);
    expect(health.message).toContain("stub mode");

    const submission = await adapter.submitTask({
      taskId: "task-1",
      runId: "run-1",
      adapterId: "cursor-agent",
      repository: { owner: "acme", name: "demo" },
      workingDirectory: "/workspace",
      environment: { objective: "Stub cursor task" },
      evidenceRequirements: []
    });

    expect(submission.state).toBe("submitted");
    expect(submission.isSynchronous).toBe(false);

    const status = await adapter.getStatus(submission.adapterRunId);
    // C7: nothing runs in stub mode, so "running" was never true. Completion now requires "completed".
    expect(status.state).toBe("completed");

    await adapter.sendFollowup(submission.adapterRunId, "Please add tests.");
    const references = await adapter.collectReferences(submission.adapterRunId);
    expect(references.some((ref) => ref.startsWith("cursor:"))).toBe(true);
  });
});
