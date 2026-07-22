import type { FastifyInstance } from "fastify";
import { runRepoScript } from "../cli-runner.ts";
import { readActiveSession } from "../session.ts";
import { cliFailure, parseLogsOutput } from "./helpers.ts";

export async function registerLogRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Querystring: { service?: string; tail?: string } }>("/api/logs", async (request, reply) => {
    const session = await readActiveSession();
    if (!session) {
      return reply.status(503).send({
        ok: false,
        error: "No active dev session — start the stack first"
      });
    }

    const service = request.query.service ?? "all";
    const tail = Number.parseInt(request.query.tail ?? "50", 10);
    const tailCount = Number.isFinite(tail) && tail > 0 ? tail : 50;

    const cliResult = await runRepoScript("scripts/logs.mjs", [
      "--tail",
      String(tailCount),
      "--service",
      service
    ]);

    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("Failed to read logs", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return {
      ok: true,
      service,
      tail: tailCount,
      lines: parseLogsOutput(`${cliResult.stdout}\n${cliResult.stderr}`),
      raw: cliResult.stdout,
      command: cliResult.command
    };
  });
}
