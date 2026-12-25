import Fastify from "fastify";
import { is_local_request } from "@acp/config-loader";
import { registerApprovalsRoutes } from "./routes/approvals.route.ts";
import { registerHealthRoutes } from "./routes/health.route.ts";
import { registerHumanRequestsRoutes } from "./routes/human-requests.route.ts";
import { registerQueueRoutes } from "./routes/queue.route.ts";
import { registerRunLogsRoutes } from "./routes/run-logs.ts";
import { registerRunsRoutes } from "./routes/runs.route.ts";
import { registerTasksRoutes } from "./routes/tasks.route.ts";
import { registerWebhooksRoutes } from "./routes/webhooks.route.ts";
import type { DependencyContainer } from "./server/dependency-container.ts";
import { registerFastifyOtelTracing } from "./server/fastify-otel.ts";

/** Webhooks prove their origin with a signature; probes and metrics change nothing. */
const PUBLIC_ROUTES = new Set(["/webhooks/github", "/webhooks/cursor", "/health", "/ready", "/metrics"]);

export function createApp(dependencies: DependencyContainer) {
  const app = Fastify({ logger: true });

  registerFastifyOtelTracing(app);
  // There is no login. This keeps other websites in the user's browser from reading and starting work.
  app.addHook("onRequest", async (request, reply) => {
    if (!PUBLIC_ROUTES.has(request.routeOptions.url ?? "") && !is_local_request(request.headers)) {
      return reply.code(403).send({ message: "Only this machine may use this API. See ACP_HTTP_ALLOWED_HOSTS." });
    }
  });
  registerHealthRoutes(app, dependencies);
  registerTasksRoutes(app, dependencies);
  registerRunsRoutes(app, dependencies);
  registerQueueRoutes(app, dependencies);
  registerApprovalsRoutes(app, dependencies);
  registerHumanRequestsRoutes(app, dependencies);
  registerRunLogsRoutes(app, dependencies);
  registerWebhooksRoutes(app, dependencies);

  return app;
}
