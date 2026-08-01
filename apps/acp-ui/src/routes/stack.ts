import type { FastifyInstance } from "fastify";
import { runRepoScript, tryParseJson } from "../cli-runner.ts";
import {
  checkControlPlaneHealth,
  checkRedisReachable,
  readActiveSession,
  isProcessAlive,
  buildRuntimeEnv
} from "../session.ts";
import { cliFailure } from "./helpers.ts";

function parseDiagnoseOutput(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function resolveRedisEndpoint(redisUrl: string | undefined): { host: string; port: number; url: string } {
  const url = redisUrl && redisUrl.trim().length > 0 ? redisUrl : "redis://127.0.0.1:6379";

  try {
    const parsed = new URL(url);
    const port = Number.parseInt(parsed.port || "6379", 10);
    return {
      url,
      host: parsed.hostname || "127.0.0.1",
      port: Number.isInteger(port) ? port : 6379
    };
  } catch {
    return { url: "redis://127.0.0.1:6379", host: "127.0.0.1", port: 6379 };
  }
}

export async function registerStackRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/stack/status", async () => {
    const session = await readActiveSession();
    const env = await buildRuntimeEnv();
    const httpHost = session?.httpHost ?? env.ACP_HTTP_HOST ?? "127.0.0.1";
    const httpPort = session?.httpPort ?? env.ACP_HTTP_PORT ?? "3000";
    const healthUrl = `http://${httpHost}:${httpPort}/health`;
    const redis = resolveRedisEndpoint(session?.redisUrl ?? env.ACP_REDIS_URL);

    const redisReachable = await checkRedisReachable(redis.host, redis.port);
    const health = await checkControlPlaneHealth(httpHost, httpPort);

    let sessionView = null;
    let stackUp = false;

    if (session) {
      const processes: Record<string, { pid: number; alive: boolean; log?: string }> = {};

      for (const [name, entry] of Object.entries(session.processes)) {
        processes[name] = {
          pid: entry.pid,
          alive: await isProcessAlive(entry.pid),
          log: entry.log
        };
      }

      const anyAlive = Object.values(processes).some((entry) => entry.alive);
      stackUp = anyAlive && health.reachable;

      sessionView = {
        id: session.id,
        startedAt: session.startedAt,
        httpHost: session.httpHost,
        httpPort: session.httpPort,
        redisUrl: session.redisUrl,
        sessionPath: session.sessionPath,
        processes
      };
    }

    return {
      ok: true,
      stackUp,
      session: sessionView,
      health: {
        reachable: health.reachable,
        status: health.status,
        url: healthUrl
      },
      redis: {
        reachable: redisReachable,
        host: redis.host,
        port: redis.port,
        url: redis.url
      }
    };
  });

  app.post("/api/stack/start", async (_request, reply) => {
    const cliResult = await runRepoScript("scripts/dev-start-detached.mjs", [], { timeoutMs: 180_000 });

    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("Failed to start dev stack", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    const parsed = tryParseJson<{ ok?: boolean; sessionId?: string }>(cliResult.stdout);
    const sessionId = parsed.ok ? parsed.value.sessionId : undefined;

    return {
      ok: true,
      message: "Dev stack started",
      sessionId,
      command: cliResult.command,
      cliResult
    };
  });

  app.post("/api/stack/dev-up", async (_request, reply) => {
    const cliResult = await runRepoScript("scripts/dev-up.mjs", [], { timeoutMs: 180_000 });

    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("dev-up failed", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return {
      ok: true,
      message: "Infrastructure ready (Redis + diagnose)",
      command: cliResult.command,
      output: `${cliResult.stdout}\n${cliResult.stderr}`.trim()
    };
  });

  app.post<{ Body: { infra?: boolean } }>("/api/stack/stop", async (request, reply) => {
    const args = request.body?.infra ? ["--infra"] : [];
    const cliResult = await runRepoScript("scripts/dev-down.mjs", args);

    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("Failed to stop dev stack", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return {
      ok: true,
      message: request.body?.infra ? "Dev stack and Docker infra stopped" : "Dev stack stopped",
      command: cliResult.command,
      cliResult
    };
  });

  app.get<{ Querystring: { phase?: string } }>("/api/stack/diagnose", async (request, reply) => {
    const phase = request.query.phase === "preflight" ? "preflight" : "ready";
    const cliResult = await runRepoScript("scripts/diagnose-startup.mjs", ["--phase", phase], {
      timeoutMs: 60_000
    });

    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("Startup diagnosis reported failures", cliResult, 502);
      return reply.status(failure.statusCode).send({
        ...failure.body,
        lines: parseDiagnoseOutput(`${cliResult.stdout}\n${cliResult.stderr}`)
      });
    }

    return {
      ok: true,
      phase,
      lines: parseDiagnoseOutput(`${cliResult.stdout}\n${cliResult.stderr}`),
      command: cliResult.command
    };
  });

  app.get("/api/control-plane/metrics", async (_request, reply) => {
    const session = await readActiveSession();
    const env = await buildRuntimeEnv();
    const httpHost = session?.httpHost ?? env.ACP_HTTP_HOST ?? "127.0.0.1";
    const httpPort = session?.httpPort ?? env.ACP_HTTP_PORT ?? "3000";
    const url = `http://${httpHost}:${httpPort}/metrics`;

    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      const text = await response.text();

      if (!response.ok) {
        return reply.status(502).send({ ok: false, error: `Metrics HTTP ${response.status}`, url });
      }

      return { ok: true, url, metrics: text };
    } catch (error) {
      return reply.status(503).send({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        url
      });
    }
  });

  app.post("/api/stack/redis-start", async (_request, reply) => {
    const cliResult = await runRepoScript("scripts/ui-redis-start.mjs", [], { timeoutMs: 60_000 });

    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("Failed to start Redis", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    const parsed = tryParseJson<{ ok?: boolean; message?: string }>(cliResult.stdout.trim());
    const env = await buildRuntimeEnv();
    const redis = resolveRedisEndpoint(env.ACP_REDIS_URL);
    const redisReachable = await checkRedisReachable(redis.host, redis.port);

    return {
      ok: true,
      message: parsed.ok ? parsed.value.message : "Redis start command completed",
      redis: {
        reachable: redisReachable,
        host: redis.host,
        port: redis.port,
        url: redis.url
      },
      command: cliResult.command,
      cliResult
    };
  });

  app.post<{ Body: { app?: string } }>("/api/stack/start-app", async (request, reply) => {
    const appName = request.body?.app;

    if (appName !== "control-plane" && appName !== "worker") {
      return reply.status(400).send({ ok: false, error: "app must be control-plane or worker" });
    }

    const cliResult = await runRepoScript("scripts/ui-run-app-detached.mjs", [appName], {
      timeoutMs: 120_000
    });

    if (cliResult.exitCode !== 0) {
      const failure = cliFailure(`Failed to start ${appName}`, cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    const parsed = tryParseJson<{ ok?: boolean; pid?: number; app?: string }>(cliResult.stdout.trim());

    return {
      ok: true,
      message: `${appName} started`,
      app: appName,
      pid: parsed.ok ? parsed.value.pid : undefined,
      command: cliResult.command,
      cliResult
    };
  });
}
