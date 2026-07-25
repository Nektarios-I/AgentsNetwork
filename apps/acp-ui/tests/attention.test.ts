import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/server.ts";
import type { CliResult } from "../src/cli-runner.ts";

const mockRunRepoScript = vi.fn();

vi.mock("../src/cli-runner.ts", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/cli-runner.ts")>();
  return {
    ...original,
    runRepoScript: (...args: unknown[]) => mockRunRepoScript(...args)
  };
});

vi.mock("../src/session.ts", () => ({
  readActiveSession: () => null,
  isProcessAlive: () => false,
  buildRuntimeEnv: async () => ({ ACP_HTTP_HOST: "127.0.0.1", ACP_HTTP_PORT: "3000" }),
  checkRedisReachable: async () => true,
  checkControlPlaneHealth: async () => ({ reachable: false, status: null })
}));

vi.mock("../src/recent-runs.ts", () => ({
  readRecentRuns: () => [],
  appendRecentRun: () => undefined,
  clearRecentRuns: () => undefined
}));

function cliOk(stdout: string): CliResult {
  return { command: "node scripts/dev-cli.mjs", stdout, stderr: "", exitCode: 0 };
}

describe("attention routes", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    mockRunRepoScript.mockReset();
    app = await buildApp();
  });

  afterEach(async () => {
    await app.close();
  });

  it("GET /api/attention bridges attention list CLI", async () => {
    mockRunRepoScript.mockResolvedValueOnce(
      cliOk(JSON.stringify({ approvals: [{ id: "a1" }], human_requests: [], count: 1 }))
    );

    const response = await app.inject({ method: "GET", url: "/api/attention" });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.ok).toBe(true);
    expect(body.attention.count).toBe(1);
    expect(mockRunRepoScript).toHaveBeenCalledWith("scripts/dev-cli.mjs", ["attention", "list"]);
  });

  it("POST /api/approvals/:id/decide bridges decide CLI including constraints", async () => {
    mockRunRepoScript.mockResolvedValueOnce(cliOk(JSON.stringify({ state: "completed" })));

    const response = await app.inject({
      method: "POST",
      url: "/api/approvals/approval-1/decide",
      payload: {
        decision: "approve_with_constraints",
        one_iteration_only: true,
        comment: "narrow"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().ok).toBe(true);
    expect(mockRunRepoScript).toHaveBeenCalledWith(
      "scripts/dev-cli.mjs",
      expect.arrayContaining([
        "run",
        "approvals",
        "decide",
        "approval-1",
        "--decision",
        "approve_with_constraints",
        "--one-iteration-only",
        "--comment",
        "narrow"
      ])
    );
  });

  it("POST /api/human-requests/:id/respond bridges respond CLI", async () => {
    mockRunRepoScript.mockResolvedValueOnce(cliOk(JSON.stringify({ resumed: true })));

    const response = await app.inject({
      method: "POST",
      url: "/api/human-requests/human-1/respond",
      payload: {
        action: "answer",
        answer_text: "option A"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().ok).toBe(true);
    expect(mockRunRepoScript).toHaveBeenCalledWith(
      "scripts/dev-cli.mjs",
      expect.arrayContaining([
        "run",
        "questions",
        "respond",
        "human-1",
        "--action",
        "answer",
        "--answer-text",
        "option A"
      ])
    );
  });
});
