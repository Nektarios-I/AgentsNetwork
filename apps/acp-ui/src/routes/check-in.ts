import type { FastifyInstance, FastifyReply } from "fastify";
import { runRepoScript, tryParseJson } from "../cli-runner.ts";
import { cliFailure } from "./helpers.ts";

async function run_cli(reply: FastifyReply, name: string, args: string[]): Promise<unknown> {
  const result = await runRepoScript("scripts/dev-cli.mjs", args);
  const parsed = tryParseJson<unknown>(result.stdout);
  if (result.exitCode !== 0 || !parsed.ok) {
    const failure = cliFailure("ACP did not answer. Is the stack running?", result, 502);
    return reply.status(failure.statusCode).send(failure.body);
  }
  return { ok: true, [name]: parsed.value };
}

export async function registerCheckInRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Querystring: { hours?: string } }>("/api/check-in", (request, reply) => {
    const hours = Number(request.query.hours);
    return run_cli(reply, "check_in", ["checkin", "--json", "--hours", String(hours > 0 ? hours : 24)]);
  });

  app.post<{ Params: { runId: string } }>("/api/runs/:runId/deliver", (request, reply) =>
    run_cli(reply, "result", ["queue", "deliver", request.params.runId])
  );
}
