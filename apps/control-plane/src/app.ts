import Fastify from "fastify";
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

export function createApp(dependencies: DependencyContainer) {
  const app = Fastify({ logger: true });

  registerFastifyOtelTracing(app);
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
