import type { FastifyInstance } from "fastify";
import { resolveIntegrationConfiguration } from "@acp/config-loader";
import { normalizeGitHubWebhookEvent, verifyWebhookSignature } from "@acp/github-integration";
import { createSyncEventsQueue } from "@acp/worker-queues";
import type { DependencyContainer } from "../server/dependency-container.ts";

export function registerWebhooksRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  app.post("/webhooks/github", async (request, reply) => {
    const integration = resolveIntegrationConfiguration();
    const signature = request.headers["x-hub-signature-256"];
    const eventTypeHeader = request.headers["x-github-event"];
    const deliveryIdHeader = request.headers["x-github-delivery"];
    const payloadObject = (request.body ?? {}) as Record<string, unknown>;
    const payload = JSON.stringify(payloadObject);
    const signatureHeader = Array.isArray(signature) ? signature[0] : signature;
    const eventType = Array.isArray(eventTypeHeader) ? eventTypeHeader[0] : eventTypeHeader ?? "unknown";
    const deliveryId = Array.isArray(deliveryIdHeader) ? deliveryIdHeader[0] : deliveryIdHeader;

    const hasSecret = Boolean(integration.github.webhookSecret);
    const isValid =
      hasSecret &&
      verifyWebhookSignature(integration.github.webhookSecret ?? "", payload, signatureHeader);

    if (hasSecret && !isValid) {
      dependencies.logger.warn("github webhook rejected: invalid signature", { eventType, deliveryId });
      reply.code(401);
      return { message: "Invalid webhook signature." };
    }

    if (!hasSecret && !integration.github.allowUnsignedWebhooks) {
      dependencies.logger.warn("github webhook rejected: secret not configured", { eventType, deliveryId });
      reply.code(401);
      return {
        message: "Webhook secret not configured. Set ACP_GITHUB_WEBHOOK_SECRET or ACP_GITHUB_WEBHOOK_ALLOW_UNSIGNED=true in development."
      };
    }

    const normalized = normalizeGitHubWebhookEvent(eventType, payloadObject, deliveryId);
    const runId = normalized.runId ?? `webhook-${deliveryId ?? Date.now()}`;

    const syncEventsQueue = createSyncEventsQueue(dependencies.redis);
    await syncEventsQueue.add("github-webhook", {
      runId,
      source: "github",
      eventType: normalized.eventType,
      action: normalized.action,
      payload: normalized.payload
    });

    dependencies.logger.info("github webhook accepted", {
      eventType: normalized.eventType,
      action: normalized.action,
      runId,
      mode: hasSecret ? "verified" : "unsigned-dev"
    });

    return {
      accepted: true,
      runId,
      eventType: normalized.eventType,
      mode: hasSecret ? "verified" : "unsigned-dev"
    };
  });
}
