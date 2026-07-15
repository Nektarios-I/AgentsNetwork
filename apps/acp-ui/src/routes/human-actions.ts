import type { FastifyInstance } from "fastify";
import { loadHumanActions } from "../human-actions.ts";

export async function registerHumanActionsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/human-actions", async (_request, reply) => {
    const result = loadHumanActions();

    if (!result.ok) {
      return reply.status(404).send({ ok: false, error: result.error });
    }

    return {
      ok: true,
      sections: result.sections,
      docs: ["HUMAN_ACTIONS.md", "docs/A3_ENV_SETUP.md", "DEVELOPMENT.md"]
    };
  });
}
