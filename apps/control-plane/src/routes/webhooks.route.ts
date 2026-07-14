import type { FastifyInstance } from "fastify";
import { verifyWebhookSignature } from "@acp/github-integration";
import type { DependencyContainer } from "../server/dependency-container.ts";

export function registerWebhooksRoutes(app: FastifyInstance, _dependencies: DependencyContainer): void {
  app.post("/webhooks/github", async (request, reply) => {
    const secret = process.env.ACP_GITHUB_WEBHOOK_SECRET ?? "";
    const signature = request.headers["x-hub-signature-256"];
    const payload = JSON.stringify(request.body ?? {});

    const signatureHeader = Array.isArray(signature) ? signature[0] : signature;
    const isValid = verifyWebhookSignature(secret, payload, signatureHeader);

    if (!isValid) {
      reply.code(401);
      return { message: "Invalid webhook signature." };
    }

    return { accepted: true };
  });
}
