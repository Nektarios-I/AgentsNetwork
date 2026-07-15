import type { FastifyInstance } from "fastify";
import { checkEnvironment } from "../env-check.ts";

export async function registerEnvRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/env/check", async () => {
    const check = checkEnvironment();
    const integration = check.variables.filter((v) => v.category === "integration");
    const liveIntegrations = integration.filter((v) => v.hasValue).length;

    return {
      ok: true,
      envFileExists: check.envFileExists,
      exampleFileExists: check.exampleFileExists,
      liveIntegrations,
      integrationTotal: integration.length,
      variables: check.variables,
      note: "Values are never returned — only presence flags."
    };
  });
}
