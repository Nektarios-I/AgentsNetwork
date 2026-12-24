import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/server.ts";
import type { CliResult } from "../src/cli-runner.ts";

const mockRunRepoScript = vi.fn();
const mockReadActiveSession = vi.fn();
const mockIsProcessAlive = vi.fn();
const mockBuildRuntimeEnv = vi.fn();
const mockCheckRedisReachable = vi.fn();
const mockCheckControlPlaneHealth = vi.fn();
const mockReadRecentRuns = vi.fn();
const mockAppendRecentRun = vi.fn();
const mockClearRecentRuns = vi.fn();

vi.mock("../src/cli-runner.ts", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/cli-runner.ts")>();
  return {
    ...original,
    runRepoScript: (...args: unknown[]) => mockRunRepoScript(...args)
  };
});

vi.mock("../src/session.ts", () => ({
  readActiveSession: () => mockReadActiveSession(),
  isProcessAlive: (pid: number) => mockIsProcessAlive(pid),
  buildRuntimeEnv: () => mockBuildRuntimeEnv(),
  checkRedisReachable: () => mockCheckRedisReachable(),
  checkControlPlaneHealth: (...args: unknown[]) => mockCheckControlPlaneHealth(...args)
}));

vi.mock("../src/recent-runs.ts", () => ({
  readRecentRuns: () => mockReadRecentRuns(),
  appendRecentRun: (entry: unknown) => mockAppendRecentRun(entry),
  clearRecentRuns: () => mockClearRecentRuns()
}));

function cliOk(stdout: string, command = "node scripts/dev-cli.mjs"): CliResult {
  return { command, stdout, stderr: "", exitCode: 0 };
}

function cliFail(stderr: string, exitCode = 1): CliResult {
  return { command: "node scripts/dev-cli.mjs", stdout: "", stderr, exitCode };
}

describe("API routes", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    mockRunRepoScript.mockReset();
    mockReadActiveSession.mockReset();
    mockIsProcessAlive.mockReset();
    mockBuildRuntimeEnv.mockReset();
    mockCheckRedisReachable.mockReset();
    mockCheckControlPlaneHealth.mockReset();
    mockReadRecentRuns.mockReset();
    mockAppendRecentRun.mockReset();

    mockBuildRuntimeEnv.mockResolvedValue({
      ACP_HTTP_HOST: "127.0.0.1",
      ACP_HTTP_PORT: "3000"
    });
    mockReadActiveSession.mockResolvedValue(null);
    mockCheckRedisReachable.mockResolvedValue(true);
    mockCheckControlPlaneHealth.mockResolvedValue({ reachable: false, status: null });
    mockReadRecentRuns.mockReturnValue([]);

    app = await buildApp();
  });

  afterEach(async () => {
    await app.close();
  });

  it("GET /api/stack/status returns structured status", async () => {
    mockReadActiveSession.mockResolvedValue({
      id: "20260715120000",
      startedAt: "2026-07-15T12:00:00.000Z",
      httpHost: "127.0.0.1",
      httpPort: 3000,
      redisUrl: "redis://127.0.0.1:6379",
      sessionPath: "logs/dev-20260715120000",
      processes: {
        "control-plane": { pid: 100, log: "/tmp/cp.log" },
        worker: { pid: 101, log: "/tmp/w.log" }
      }
    });
    mockIsProcessAlive.mockImplementation((pid: number) => pid === 100 || pid === 101);
    mockCheckControlPlaneHealth.mockResolvedValue({ reachable: true, status: "ok" });

    const response = await app.inject({ method: "GET", url: "/api/stack/status" });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.stackUp).toBe(true);
    expect(body.session.processes["control-plane"].alive).toBe(true);
    expect(body.health.status).toBe("ok");
    expect(body.redis.reachable).toBe(true);
    expect(body.redis.host).toBe("127.0.0.1");
    expect(body.redis.port).toBe(6379);
  });

  it("POST /api/tasks/submit parses dev-cli JSON and records recent run", async () => {
    mockRunRepoScript.mockResolvedValue(
      cliOk(JSON.stringify({ runId: "run-1", taskId: "task-1" }, null, 2))
    );

    const response = await app.inject({
      method: "POST",
      url: "/api/tasks/submit",
      payload: { objective: "test objective", adapter: "copilot-pr" }
    });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.runId).toBe("run-1");
    expect(mockRunRepoScript).toHaveBeenCalledWith("scripts/dev-cli.mjs", [
      "task",
      "submit",
      "--objective",
      "test objective",
      "--adapter",
      "copilot-pr",
      "--policy",
      "default-review-policy",
      "--owner",
      "local",
      "--repo",
      "dev-sandbox"
    ]);
    expect(mockAppendRecentRun).toHaveBeenCalledWith(
      expect.objectContaining({ runId: "run-1", objective: "test objective" })
    );
  });

  it("POST /api/tasks/submit returns 503 when control-plane unreachable", async () => {
    mockRunRepoScript.mockResolvedValue(
      cliFail("[dev-cli] control-plane not reachable at http://127.0.0.1:3000")
    );

    const response = await app.inject({
      method: "POST",
      url: "/api/tasks/submit",
      payload: { objective: "x" }
    });
    const body = response.json();

    expect(response.statusCode).toBe(503);
    expect(body.ok).toBe(false);
    expect(body.error).toContain("start the stack");
  });

  it("GET /api/runs/:runId/status marks terminal states", async () => {
    mockRunRepoScript.mockResolvedValue(cliOk(JSON.stringify({ state: "completed", runId: "run-1" })));

    const response = await app.inject({ method: "GET", url: "/api/runs/run-1/status" });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.terminal).toBe(true);
    expect(body.state).toBe("completed");
  });

  it("GET /api/runs/:runId/status marks in-progress states", async () => {
    mockRunRepoScript.mockResolvedValue(cliOk(JSON.stringify({ state: "running", runId: "run-2" })));

    const response = await app.inject({ method: "GET", url: "/api/runs/run-2/status" });
    const body = response.json();

    expect(body.terminal).toBe(false);
    expect(body.state).toBe("running");
  });

  it("GET /api/config/options lists adapters and policies", async () => {
    const response = await app.inject({ method: "GET", url: "/api/config/options" });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.adapters).toContain("copilot-pr");
    expect(body.adapters).toContain("cursor-agent");
    expect(body.policies).toContain("default-review-policy");
  });

  it("GET /api/logs returns 503 without active session", async () => {
    mockReadActiveSession.mockResolvedValue(null);

    const response = await app.inject({ method: "GET", url: "/api/logs?tail=10" });
    const body = response.json();

    expect(response.statusCode).toBe(503);
    expect(body.error).toContain("start the stack");
  });

  it("GET /api/stack/diagnose returns diagnose lines", async () => {
    mockRunRepoScript.mockResolvedValue(
      cliOk("Startup diagnosis\n- ok: Redis connectivity -> reachable", "node scripts/diagnose-startup.mjs")
    );

    const response = await app.inject({ method: "GET", url: "/api/stack/diagnose" });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.lines.some((line: string) => line.includes("Redis"))).toBe(true);
  });

  it("POST /api/stack/redis-start spawns ui-redis-start.mjs", async () => {
    mockRunRepoScript.mockResolvedValue(
      cliOk('{"ok":true,"message":"Redis reachable"}', "node scripts/ui-redis-start.mjs")
    );
    mockCheckRedisReachable.mockResolvedValue(true);

    const response = await app.inject({ method: "POST", url: "/api/stack/redis-start" });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.ok).toBe(true);
    expect(mockRunRepoScript).toHaveBeenCalledWith("scripts/ui-redis-start.mjs", [], expect.any(Object));
  });

  it("POST /api/stack/redis-start accepts JSON empty-object body", async () => {
    mockRunRepoScript.mockResolvedValue(
      cliOk('{"ok":true,"message":"Redis reachable"}', "node scripts/ui-redis-start.mjs")
    );
    mockCheckRedisReachable.mockResolvedValue(true);

    const response = await app.inject({
      method: "POST",
      url: "/api/stack/redis-start",
      headers: { "content-type": "application/json" },
      payload: {}
    });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.ok).toBe(true);
  });

  it("POST /api/stack/redis-start rejects empty body with JSON content-type", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/stack/redis-start",
      headers: { "content-type": "application/json" },
      payload: ""
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("FST_ERR_CTP_EMPTY_JSON_BODY");
  });

  it("POST /api/runs/clear clears recent runs", async () => {
    const response = await app.inject({ method: "POST", url: "/api/runs/clear" });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.ok).toBe(true);
    expect(mockClearRecentRuns).toHaveBeenCalled();
  });

  it("GET /api/runs/server parses dev-cli run list", async () => {
    mockRunRepoScript.mockResolvedValue(
      cliOk(
        JSON.stringify([
          {
            id: "run-1",
            taskId: "t1",
            adapterId: "copilot-pr",
            state: "awaiting_human",
            risk_tier: "high",
            phase: "awaiting_human",
            actor: "human",
            cycle: 2,
            waiting: { kind: "human", ref_id: "human-1", reason: "budget_exhausted" },
            updatedAt: "2026-07-15T00:00:00.000Z"
          }
        ])
      )
    );

    const response = await app.inject({ method: "GET", url: "/api/runs/server?limit=10" });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.source).toBe("server");
    expect(body.runs).toHaveLength(1);
    expect(body.runs[0].risk_tier).toBe("high");
    expect(body.runs[0].waiting.kind).toBe("human");
    expect(mockRunRepoScript).toHaveBeenCalledWith("scripts/dev-cli.mjs", ["run", "list", "--limit", "10"]);
  });

  it("GET /api/runs/:runId/usage bridges dev-cli run usage", async () => {
    mockRunRepoScript.mockResolvedValue(
      cliOk(
        JSON.stringify({
          runId: "run-1",
          aggregate: { request_count: 3, has_unavailable: true },
          budget_status: { enabled: true, state: "warning" }
        })
      )
    );

    const response = await app.inject({ method: "GET", url: "/api/runs/run-1/usage" });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.usage.aggregate.request_count).toBe(3);
    expect(body.usage.budget_status.state).toBe("warning");
    expect(mockRunRepoScript).toHaveBeenCalledWith("scripts/dev-cli.mjs", ["run", "usage", "run-1"]);
  });

  it("GET /api/env/check returns presence flags only", async () => {
    const response = await app.inject({ method: "GET", url: "/api/env/check" });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.note).toContain("never returned");
    expect(body.variables.length).toBeGreaterThan(0);
  });

  it("GET /api/policies lists policy files", async () => {
    const response = await app.inject({ method: "GET", url: "/api/policies" });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.policies).toContain("default-review-policy");
  });

  it("GET /api/policies/:name returns yaml content", async () => {
    const response = await app.inject({ method: "GET", url: "/api/policies/default-review-policy" });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.content).toContain("default-review-policy");
  });

  it("GET /api/human-actions returns checklist sections", async () => {
    const response = await app.inject({ method: "GET", url: "/api/human-actions" });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.sections.length).toBeGreaterThan(0);
  });

  it("GET /api/integrations/status returns stub/live modes", async () => {
    const response = await app.inject({ method: "GET", url: "/api/integrations/status" });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.integrations.length).toBe(3);
  });

  it("POST /api/stack/start-app spawns ui-run-app-detached", async () => {
    mockRunRepoScript.mockResolvedValue(
      cliOk('{"ok":true,"app":"control-plane","pid":1234}', "node scripts/ui-run-app-detached.mjs")
    );

    const response = await app.inject({
      method: "POST",
      url: "/api/stack/start-app",
      payload: { app: "control-plane" }
    });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.ok).toBe(true);
    expect(mockRunRepoScript).toHaveBeenCalledWith(
      "scripts/ui-run-app-detached.mjs",
      ["control-plane"],
      expect.any(Object)
    );
  });
});
