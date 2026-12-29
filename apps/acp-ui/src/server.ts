import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import Fastify, { type FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";
import { is_local_request } from "@acp/config-loader";
import { registerStackRoutes } from "./routes/stack.ts";
import { registerConfigRoutes } from "./routes/config.ts";
import { registerTaskRoutes, registerRunRoutes } from "./routes/tasks-runs.ts";
import { registerAttentionRoutes } from "./routes/attention.ts";
import { registerCheckInRoutes } from "./routes/check-in.ts";
import { registerLogRoutes } from "./routes/logs.ts";
import { registerToolsRoutes } from "./routes/tools.ts";
import { registerEnvRoutes } from "./routes/env.ts";
import { registerPolicyRoutes } from "./routes/policies.ts";
import { registerHumanActionsRoutes } from "./routes/human-actions.ts";
import { registerIntegrationRoutes } from "./routes/integrations.ts";

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

export async function registerApiRoutes(app: FastifyInstance): Promise<void> {
  await registerStackRoutes(app);
  await registerConfigRoutes(app);
  await registerTaskRoutes(app);
  await registerRunRoutes(app);
  await registerAttentionRoutes(app);
  await registerCheckInRoutes(app);
  await registerLogRoutes(app);
  await registerToolsRoutes(app);
  await registerEnvRoutes(app);
  await registerPolicyRoutes(app);
  await registerHumanActionsRoutes(app);
  await registerIntegrationRoutes(app);
}

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });

  // Without a login, only this keeps other websites in the browser from starting and approving work.
  app.addHook("onRequest", async (request, reply) => {
    if (!is_local_request(request.headers)) {
      return reply.code(403).send({ ok: false, error: "Only pages of this machine may use this server. See ACP_HTTP_ALLOWED_HOSTS." });
    }
  });
  await registerApiRoutes(app);

  await app.register(fastifyStatic, {
    root: join(packageRoot, "public"),
    prefix: "/"
  });

  app.get("/health", async () => ({
    status: "ok",
    service: "acp-ui",
    port: Number.parseInt(process.env.ACP_UI_PORT ?? "3080", 10)
  }));

  return app;
}
