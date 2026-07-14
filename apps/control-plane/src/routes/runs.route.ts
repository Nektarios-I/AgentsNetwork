import type { FastifyInstance } from "fastify";
import type { DependencyContainer } from "../server/dependency-container.ts";

export function registerRunsRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  app.get<{ Params: { runId: string } }>("/runs/:runId", async (request, reply) => {
    const projection = await dependencies.runProjectionStore.findByRunId(request.params.runId);
    if (projection) {
      dependencies.runRepository.save(projection.run);
      for (const event of projection.events) {
        dependencies.eventRepository.append(event);
      }
    }

    const run = dependencies.runRepository.findById(request.params.runId);
    if (!run) {
      reply.code(404);
      return { message: "Run not found." };
    }

    return run;
  });

  app.get<{ Params: { runId: string } }>("/runs/:runId/events", async (request) => {
    const projection = await dependencies.runProjectionStore.findByRunId(request.params.runId);
    if (projection) {
      for (const event of projection.events) {
        dependencies.eventRepository.append(event);
      }
    }

    return dependencies.eventRepository.listByRunId(request.params.runId);
  });
}
