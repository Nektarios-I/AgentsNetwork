import type { FastifyInstance } from "fastify";
import { runRepoScript } from "../cli-runner.ts";
import { cliFailure } from "./helpers.ts";

const LONG_TIMEOUT = 600_000;

export async function registerToolsRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/tools/bootstrap", async (_request, reply) => {
    const cliResult = await runRepoScript("scripts/bootstrap.mjs", [], { timeoutMs: LONG_TIMEOUT });

    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("Bootstrap failed", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return {
      ok: true,
      message: "Bootstrap completed",
      command: cliResult.command,
      output: `${cliResult.stdout}\n${cliResult.stderr}`.trim()
    };
  });

  app.post("/api/tools/test", async (_request, reply) => {
    const cliResult = await runRepoScript("scripts/ui-pnpm-run.mjs", ["test"], { timeoutMs: LONG_TIMEOUT });

    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("Tests failed", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return {
      ok: true,
      message: "Tests passed",
      command: cliResult.command,
      output: `${cliResult.stdout}\n${cliResult.stderr}`.trim()
    };
  });

  app.post("/api/tools/test-e2e", async (_request, reply) => {
    const cliResult = await runRepoScript("scripts/ui-pnpm-run.mjs", ["run", "test:e2e"], {
      timeoutMs: LONG_TIMEOUT
    });

    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("E2E tests failed", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return {
      ok: true,
      message: "E2E tests passed",
      command: cliResult.command,
      output: `${cliResult.stdout}\n${cliResult.stderr}`.trim()
    };
  });

  app.post("/api/tools/typecheck", async (_request, reply) => {
    const cliResult = await runRepoScript("scripts/ui-pnpm-run.mjs", ["run", "typecheck"], {
      timeoutMs: LONG_TIMEOUT
    });

    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("Typecheck failed", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return {
      ok: true,
      message: "Typecheck passed",
      command: cliResult.command,
      output: `${cliResult.stdout}\n${cliResult.stderr}`.trim()
    };
  });

  app.post("/api/tools/build-images", async (_request, reply) => {
    const cliResult = await runRepoScript("scripts/build-images.mjs", [], { timeoutMs: LONG_TIMEOUT });

    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("Build images failed", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return {
      ok: true,
      message: "Build images completed",
      command: cliResult.command,
      output: `${cliResult.stdout}\n${cliResult.stderr}`.trim()
    };
  });
}
