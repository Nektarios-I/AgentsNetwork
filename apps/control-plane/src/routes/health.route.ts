import type { FastifyInstance } from "fastify";
import type { DependencyContainer } from "../server/dependency-container.ts";
import { renderPrometheusMetrics } from "@acp/observability";

export function registerHealthRoutes(app: FastifyInstance, dependencies?: DependencyContainer): void {
  app.get("/health", async () => ({
    status: "ok",
    timestamp: new Date().toISOString()
  }));

  app.get("/ready", async (_request, reply) => {
    if (!dependencies?.redis) {
      return {
        ready: true,
        timestamp: new Date().toISOString()
      };
    }

    try {
      const pong = await dependencies.redis.ping();
      const ready = pong === "PONG";

      if (!ready) {
        reply.code(503);
      }

      return {
        ready,
        redis: ready ? "connected" : "unreachable",
        timestamp: new Date().toISOString()
      };
    } catch {
      reply.code(503);
      return {
        ready: false,
        redis: "unreachable",
        timestamp: new Date().toISOString()
      };
    }
  });

  app.get("/metrics", async (_request, reply) => {
    if (!dependencies?.metrics) {
      reply.code(503);
      return "metrics unavailable";
    }

    reply.header("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    return renderPrometheusMetrics(dependencies.metrics, "control-plane");
  });
}
