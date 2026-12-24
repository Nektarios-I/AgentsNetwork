import type { FastifyInstance } from "fastify";
import { ADAPTER_IDS, DEFAULT_ADAPTER, DEFAULT_POLICY } from "../constants.ts";
import { listPolicyNames } from "../policies.ts";

export async function registerConfigRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/config/options", async () => ({
    ok: true,
    adapters: [...ADAPTER_IDS],
    supportedAdapters: [DEFAULT_ADAPTER],
    defaultPolicy: DEFAULT_POLICY,
    policies: listPolicyNames(),
    reviewSimulationOptions: ["", "remediate-once"]
  }));
}
