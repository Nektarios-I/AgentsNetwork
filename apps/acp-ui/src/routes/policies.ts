import type { FastifyInstance } from "fastify";
import { listPolicyNames, readPolicyYaml } from "../policies.ts";

export async function registerPolicyRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/policies", async () => ({
    ok: true,
    policies: listPolicyNames()
  }));

  app.get<{ Params: { name: string } }>("/api/policies/:name", async (request, reply) => {
    const result = readPolicyYaml(request.params.name);

    if (!result.ok) {
      return reply.status(404).send({ ok: false, error: result.error });
    }

    return {
      ok: true,
      name: result.name,
      content: result.content
    };
  });
}
