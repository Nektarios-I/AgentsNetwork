import Fastify from "fastify";
import { registerHealthRoutes } from "./routes/health.route";
import { registerRunsRoutes } from "./routes/runs.route";
import { registerTasksRoutes } from "./routes/tasks.route";
import { registerWebhooksRoutes } from "./routes/webhooks.route";
import type { DependencyContainer } from "./server/dependency-container";

export function createApp(dependencies: DependencyContainer) {
  const app = Fastify({ logger: true });

  registerHealthRoutes(app);
  registerTasksRoutes(app, dependencies);
  registerRunsRoutes(app, dependencies);
  registerWebhooksRoutes(app, dependencies);

  return app;
}
