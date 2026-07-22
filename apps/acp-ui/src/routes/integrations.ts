import type { FastifyInstance } from "fastify";
import { getIntegrationStatus } from "../integrations.ts";

export async function registerIntegrationRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/integrations/status", async () => ({
    ok: true,
    integrations: getIntegrationStatus(),
    note: "Derived from .env presence only — stub when var missing or empty."
  }));
}
