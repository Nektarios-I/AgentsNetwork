import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { ADAPTER_IDS } from "../constants.ts";
import { getRepoRoot } from "../repo-root.ts";

export async function registerConfigRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/config/options", async () => {
    const policiesDir = join(getRepoRoot(), "config", "policies");
    let policies: string[] = [];

    try {
      policies = readdirSync(policiesDir)
        .filter((name) => name.endsWith(".yaml"))
        .map((name) => name.replace(/\.yaml$/, ""))
        .sort();
    } catch {
      policies = ["default-review-policy"];
    }

    return {
      ok: true,
      adapters: [...ADAPTER_IDS],
      policies,
      reviewSimulationOptions: ["", "remediate-once"]
    };
  });
}
