import type { FastifyInstance } from "fastify";
import { resolveIntegrationConfiguration } from "@acp/config-loader";
import { normalizeGitHubWebhookEvent, verifyWebhookSignature } from "@acp/github-integration";
import { normalizeCursorWebhookEvent } from "@acp/adapter-cursor-agent";
import { createSyncEventsQueue } from "@acp/worker-queues";
import { ACP_METRICS } from "@acp/observability";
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

    dependencies.metrics.incrementCounter(ACP_METRICS.webhooksGitHub);

    return {
      accepted: true,
      runId,
      eventType: normalized.eventType,
      mode: hasSecret ? "verified" : "unsigned-dev"
    };
  });

  app.post("/webhooks/cursor", async (request, reply) => {
    const integration = resolveIntegrationConfiguration();
    const signature = request.headers["x-cursor-signature-256"] ?? request.headers["x-acp-signature-256"];
    const payloadObject = (request.body ?? {}) as Record<string, unknown>;
    const payload = JSON.stringify(payloadObject);
    const signatureHeader = Array.isArray(signature) ? signature[0] : signature;

    const hasSecret = Boolean(integration.cursor.webhookSecret);
    const isValid =
      hasSecret &&
      verifyWebhookSignature(integration.cursor.webhookSecret ?? "", payload, signatureHeader);

    if (hasSecret && !isValid) {
      dependencies.logger.warn("cursor webhook rejected: invalid signature");
      reply.code(401);
      return { message: "Invalid webhook signature." };
    }

    if (!hasSecret && !integration.cursor.allowUnsignedWebhooks) {
      dependencies.logger.warn("cursor webhook rejected: secret not configured");
      reply.code(401);
      return {
        message:
          "Cursor webhook secret not configured. Set ACP_CURSOR_WEBHOOK_SECRET or allow unsigned webhooks in development."
      };
    }

    const normalized = normalizeCursorWebhookEvent(payloadObject);
    if (!normalized) {
      reply.code(400);
      return { message: "Cursor webhook payload must include runId." };
    }

    const projection = await dependencies.runProjectionStore.findByRunId(normalized.runId);
    const task = projection ? dependencies.taskRepository.findById(projection.run.taskId) : undefined;

    const syncEventsQueue = createSyncEventsQueue(dependencies.redis);
    await syncEventsQueue.add("cursor-webhook", {
      runId: normalized.runId,
      source: "cursor",
      eventType: normalized.status,
      payload: normalized,
      task
    });

    dependencies.logger.info("cursor webhook accepted", {
      runId: normalized.runId,
      status: normalized.status,
      mode: hasSecret ? "verified" : "unsigned-dev"
    });

    dependencies.metrics.incrementCounter(ACP_METRICS.webhooksCursor);

    return {
      accepted: true,
      runId: normalized.runId,
      status: normalized.status,
      mode: hasSecret ? "verified" : "unsigned-dev"
    };
  });
}
