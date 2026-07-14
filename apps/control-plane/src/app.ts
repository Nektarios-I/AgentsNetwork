import Fastify from "fastify";
import { registerHealthRoutes } from "./routes/health.route.ts";
import { registerRunsRoutes } from "./routes/runs.route.ts";
import { registerTasksRoutes } from "./routes/tasks.route.ts";
import { registerWebhooksRoutes } from "./routes/webhooks.route.ts";
import type { DependencyContainer } from "./server/dependency-container.ts";

export function createApp(dependencies: DependencyContainer) {
  const app = Fastify({ logger: true });

  registerHealthRoutes(app, dependencies);
  registerTasksRoutes(app, dependencies);
  registerRunsRoutes(app, dependencies);
  registerWebhooksRoutes(app, dependencies);

  return app;
}
