import type { FastifyInstance } from "fastify";
import type { DependencyContainer } from "../server/dependency-container";

export function registerRunsRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  app.get<{ Params: { runId: string } }>("/runs/:runId", async (request, reply) => {
    const run = dependencies.runRepository.findById(request.params.runId);
    if (!run) {
      reply.code(404);
      return { message: "Run not found." };
    }

    return run;
  });

  app.get<{ Params: { runId: string } }>("/runs/:runId/events", async (request) => {
    return dependencies.eventRepository.listByRunId(request.params.runId);
  });
}
