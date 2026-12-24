import type { FastifyInstance } from "fastify";
import { runRepoScript, tryParseJson } from "../cli-runner.ts";
import { appendRecentRun, readRecentRuns, clearRecentRuns } from "../recent-runs.ts";
import { DEFAULT_ADAPTER, DEFAULT_POLICY, TERMINAL_RUN_STATES } from "../constants.ts";
import { cliFailure } from "./helpers.ts";

interface TaskSubmitBody {
  objective?: string;
  adapter?: string;
  policy?: string;
  owner?: string;
  repo?: string;
  name?: string;
  risk_tier?: string;
  reviewSimulation?: string;
}

interface TaskSubmitResult {
  runId?: string;
  taskId?: string;
  id?: string;
}

interface RunStatus {
  state?: string;
  runId?: string;
  taskId?: string;
}

export async function registerTaskRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: TaskSubmitBody }>("/api/tasks/submit", async (request, reply) => {
    const body = request.body ?? {};
    const objective = body.objective?.trim();

    if (!objective) {
      return reply.status(400).send({ ok: false, error: "objective is required" });
    }

    const args = [
      "task",
      "submit",
      "--objective",
      objective,
      "--adapter",
      body.adapter ?? DEFAULT_ADAPTER,
      "--policy",
      body.policy ?? DEFAULT_POLICY,
      "--owner",
      body.owner ?? "local",
      "--repo",
      body.repo ?? "dev-sandbox"
    ];

    if (body.name?.trim()) {
      args.push("--name", body.name.trim());
    }

    if (body.risk_tier?.trim()) {
      args.push("--risk-tier", body.risk_tier.trim());
    }

    if (body.reviewSimulation?.trim()) {
      args.push("--review-simulation", body.reviewSimulation.trim());
    }

    const cliResult = await runRepoScript("scripts/dev-cli.mjs", args);

    if (cliResult.exitCode !== 0) {
      const message = cliResult.stderr.includes("control-plane not reachable")
        ? "Control-plane not reachable — start the stack first"
        : "Task submit failed";
      const failure = cliFailure(message, cliResult, cliResult.stderr.includes("control-plane") ? 503 : 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    const parsed = tryParseJson<TaskSubmitResult>(cliResult.stdout);
    if (!parsed.ok) {
      const failure = cliFailure(`Could not parse dev-cli JSON: ${parsed.error}`, cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    const result = parsed.value;
    const runId = result.runId;
    const taskId = result.taskId ?? result.id ?? body.name ?? "unknown";

    if (runId) {
      appendRecentRun({
        runId,
        taskId,
        objective,
        adapter: body.adapter ?? DEFAULT_ADAPTER,
        policy: body.policy ?? DEFAULT_POLICY,
        submittedAt: new Date().toISOString()
      });
    }

    return {
      ok: true,
      result: parsed.value,
      runId,
      taskId,
      command: cliResult.command
    };
  });
}

interface RunSummary {
  id: string;
  taskId: string;
  adapterId: string;
  state: string;
  risk_tier?: string;
  phase?: string;
  actor?: string;
  cycle?: number;
  waiting?: {
    kind?: string;
    ref_id?: string;
    reason?: string;
  };
  updatedAt: string;
}

export async function registerRunRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/runs/local", async () => ({
    ok: true,
    source: "local",
    runs: readRecentRuns()
  }));

  app.get("/api/runs", async () => ({
    ok: true,
    source: "local",
    runs: readRecentRuns()
  }));

  app.get<{ Querystring: { limit?: string } }>("/api/runs/server", async (request, reply) => {
    const limit = Number.parseInt(request.query.limit ?? "20", 10);
    const boundedLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : 20;
    const cliResult = await runRepoScript("scripts/dev-cli.mjs", [
      "run",
      "list",
      "--limit",
      String(boundedLimit)
    ]);

    if (cliResult.exitCode !== 0) {
      const message = cliResult.stderr.includes("control-plane not reachable")
        ? "Control-plane not reachable — start the stack first"
        : "Run list failed";
      const failure = cliFailure(message, cliResult, cliResult.stderr.includes("control-plane") ? 503 : 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    const parsed = tryParseJson<RunSummary[]>(cliResult.stdout);
    if (!parsed.ok) {
      const failure = cliFailure(`Could not parse dev-cli JSON: ${parsed.error}`, cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return {
      ok: true,
      source: "server",
      runs: parsed.value,
      command: cliResult.command
    };
  });

  app.post("/api/runs/clear", async () => {
    clearRecentRuns();
    return { ok: true, message: "Recent runs cleared" };
  });

  app.get<{ Params: { runId: string } }>("/api/runs/:runId/status", async (request, reply) => {
    const { runId } = request.params;
    const cliResult = await runRepoScript("scripts/dev-cli.mjs", ["run", "status", runId]);

    if (cliResult.exitCode !== 0) {
      const message = cliResult.stderr.includes("control-plane not reachable")
        ? "Control-plane not reachable — start the stack first"
        : "Run status failed";
      const failure = cliFailure(message, cliResult, cliResult.stderr.includes("control-plane") ? 503 : 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    const parsed = tryParseJson<RunStatus>(cliResult.stdout);
    if (!parsed.ok) {
      const failure = cliFailure(`Could not parse dev-cli JSON: ${parsed.error}`, cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    const state = parsed.value.state ?? "unknown";

    return {
      ok: true,
      run: parsed.value,
      state,
      terminal: TERMINAL_RUN_STATES.has(state),
      integrationModes:
        (parsed.value as { metadata?: { integrationModes?: Record<string, string> } }).metadata
          ?.integrationModes ?? null,
      command: cliResult.command
    };
  });

  app.get<{ Params: { runId: string } }>("/api/runs/:runId/events", async (request, reply) => {
    const { runId } = request.params;
    const cliResult = await runRepoScript("scripts/dev-cli.mjs", ["run", "events", runId]);

    if (cliResult.exitCode !== 0) {
      const message = cliResult.stderr.includes("control-plane not reachable")
        ? "Control-plane not reachable — start the stack first"
        : "Run events failed";
      const failure = cliFailure(message, cliResult, cliResult.stderr.includes("control-plane") ? 503 : 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    const parsed = tryParseJson<unknown>(cliResult.stdout);
    if (!parsed.ok) {
      const failure = cliFailure(`Could not parse dev-cli JSON: ${parsed.error}`, cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return {
      ok: true,
      events: parsed.value,
      command: cliResult.command
    };
  });

  app.get<{ Params: { runId: string } }>("/api/runs/:runId/usage", async (request, reply) => {
    const { runId } = request.params;
    const cliResult = await runRepoScript("scripts/dev-cli.mjs", ["run", "usage", runId]);

    if (cliResult.exitCode !== 0) {
      const message = cliResult.stderr.includes("control-plane not reachable")
        ? "Control-plane not reachable — start the stack first"
        : "Run usage failed";
      const failure = cliFailure(message, cliResult, cliResult.stderr.includes("control-plane") ? 503 : 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    const parsed = tryParseJson<unknown>(cliResult.stdout);
    if (!parsed.ok) {
      const failure = cliFailure(`Could not parse dev-cli JSON: ${parsed.error}`, cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return {
      ok: true,
      usage: parsed.value,
      command: cliResult.command
    };
  });
}
