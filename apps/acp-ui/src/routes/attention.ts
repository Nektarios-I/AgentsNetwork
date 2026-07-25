import type { FastifyInstance } from "fastify";
import { runRepoScript, tryParseJson } from "../cli-runner.ts";
import { cliFailure } from "./helpers.ts";

export async function registerAttentionRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/attention", async (_request, reply) => {
    const cliResult = await runRepoScript("scripts/dev-cli.mjs", ["attention", "list"]);
    if (cliResult.exitCode !== 0) {
      const message = cliResult.stderr.includes("control-plane not reachable")
        ? "Control-plane not reachable — start the stack first"
        : "Attention list failed";
      const failure = cliFailure(
        message,
        cliResult,
        cliResult.stderr.includes("control-plane") ? 503 : 502
      );
      return reply.status(failure.statusCode).send(failure.body);
    }

    const parsed = tryParseJson<unknown>(cliResult.stdout);
    if (!parsed.ok) {
      const failure = cliFailure(`Could not parse dev-cli JSON: ${parsed.error}`, cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return { ok: true, attention: parsed.value, command: cliResult.command };
  });

  app.post<{
    Params: { approvalId: string };
    Body: {
      decision?: string;
      comment?: string;
      one_iteration_only?: boolean;
      read_only_mode?: boolean;
      confirm_before_external_action?: boolean;
      narrower_scope?: string;
      environment?: string;
    };
  }>("/api/approvals/:approvalId/decide", async (request, reply) => {
    const decision = request.body?.decision?.trim();
    if (!decision) {
      return reply.status(400).send({ ok: false, error: "decision is required" });
    }

    const args = [
      "run",
      "approvals",
      "decide",
      request.params.approvalId,
      "--decision",
      decision
    ];
    if (request.body?.comment) args.push("--comment", request.body.comment);
    if (request.body?.one_iteration_only) args.push("--one-iteration-only");
    if (request.body?.read_only_mode) args.push("--read-only-mode");
    if (request.body?.confirm_before_external_action) args.push("--confirm-before-external-action");
    if (request.body?.narrower_scope) args.push("--narrower-scope", request.body.narrower_scope);
    if (request.body?.environment) args.push("--environment", request.body.environment);

    const cliResult = await runRepoScript("scripts/dev-cli.mjs", args);
    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("Approval decide failed", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    const parsed = tryParseJson<unknown>(cliResult.stdout);
    if (!parsed.ok) {
      const failure = cliFailure(`Could not parse dev-cli JSON: ${parsed.error}`, cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return { ok: true, result: parsed.value, command: cliResult.command };
  });

  app.post<{
    Params: { requestId: string };
    Body: {
      action?: string;
      answer_text?: string;
      option_id?: string;
      secret_ref?: string;
      attestation?: string;
      comment?: string;
    };
  }>("/api/human-requests/:requestId/respond", async (request, reply) => {
    const action = request.body?.action?.trim();
    if (!action) {
      return reply.status(400).send({ ok: false, error: "action is required" });
    }

    const args = [
      "run",
      "questions",
      "respond",
      request.params.requestId,
      "--action",
      action
    ];
    if (request.body?.answer_text) args.push("--answer-text", request.body.answer_text);
    if (request.body?.option_id) args.push("--option-id", request.body.option_id);
    if (request.body?.secret_ref) args.push("--secret-ref", request.body.secret_ref);
    if (request.body?.attestation) args.push("--attestation", request.body.attestation);
    if (request.body?.comment) args.push("--comment", request.body.comment);

    const cliResult = await runRepoScript("scripts/dev-cli.mjs", args);
    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("Human request respond failed", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    const parsed = tryParseJson<unknown>(cliResult.stdout);
    if (!parsed.ok) {
      const failure = cliFailure(`Could not parse dev-cli JSON: ${parsed.error}`, cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }

    return { ok: true, result: parsed.value, command: cliResult.command };
  });

  app.get<{ Params: { runId: string } }>("/api/runs/:runId/approvals", async (request, reply) => {
    const cliResult = await runRepoScript("scripts/dev-cli.mjs", [
      "run",
      "approvals",
      "list",
      request.params.runId
    ]);
    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("Approvals list failed", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }
    const parsed = tryParseJson<unknown>(cliResult.stdout);
    if (!parsed.ok) {
      const failure = cliFailure(`Could not parse dev-cli JSON: ${parsed.error}`, cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }
    return { ok: true, approvals: parsed.value, command: cliResult.command };
  });

  app.get<{ Params: { runId: string } }>("/api/runs/:runId/human-requests", async (request, reply) => {
    const cliResult = await runRepoScript("scripts/dev-cli.mjs", [
      "run",
      "questions",
      "list",
      request.params.runId
    ]);
    if (cliResult.exitCode !== 0) {
      const failure = cliFailure("Human requests list failed", cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }
    const parsed = tryParseJson<unknown>(cliResult.stdout);
    if (!parsed.ok) {
      const failure = cliFailure(`Could not parse dev-cli JSON: ${parsed.error}`, cliResult, 502);
      return reply.status(failure.statusCode).send(failure.body);
    }
    return { ok: true, human_requests: parsed.value, command: cliResult.command };
  });
}
