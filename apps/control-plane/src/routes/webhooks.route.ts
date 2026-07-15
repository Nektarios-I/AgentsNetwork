import type { FastifyInstance } from "fastify";
import { resolveIntegrationConfiguration } from "@acp/config-loader";
import { normalizeGitHubWebhookEvent, verifyWebhookSignature } from "@acp/github-integration";
import { normalizeCursorWebhookEvent } from "@acp/adapter-cursor-agent";
import { createSyncEventsQueue } from "@acp/worker-queues";
import { ACP_METRICS } from "@acp/observability";
import type { StoredWebhookDelivery } from "@acp/persistence";
import type { DependencyContainer } from "../server/dependency-container.ts";

async function enqueueGitHubWebhook(
  dependencies: DependencyContainer,
  input: {
    runId: string;
    eventType: string;
    action?: string;
    payload: Record<string, unknown>;
    deliveryId?: string;
    replay?: boolean;
  }
): Promise<void> {
  const syncEventsQueue = createSyncEventsQueue(dependencies.redis);
  await syncEventsQueue.add(
    input.replay ? "github-webhook-replay" : "github-webhook",
    {
      runId: input.runId,
      source: "github",
      eventType: input.eventType,
      action: input.action,
      payload: input.payload,
      deliveryId: input.deliveryId,
      replay: input.replay
    },
    input.deliveryId ? { jobId: `${input.replay ? "replay" : "github"}-${input.deliveryId}-${Date.now()}` } : undefined
  );
}

export function registerWebhooksRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  app.get<{ Querystring: { limit?: string } }>("/webhooks/deliveries", async (request) => {
    const parsedLimit = Number.parseInt(request.query.limit ?? "20", 10);
    const limit = Number.isFinite(parsedLimit) ? parsedLimit : 20;
    const deliveries = await dependencies.webhookDeliveryStore.listRecent(limit);

    return {
      deliveries,
      count: deliveries.length
    };
  });

  app.post<{ Params: { deliveryId: string } }>("/webhooks/github/replay/:deliveryId", async (request, reply) => {
    const delivery = await dependencies.webhookDeliveryStore.findByDeliveryId(request.params.deliveryId);
    if (!delivery) {
      reply.code(404);
      return { message: `Webhook delivery ${request.params.deliveryId} not found.` };
    }

    await enqueueGitHubWebhook(dependencies, {
      runId: delivery.runId,
      eventType: delivery.eventType,
      action: delivery.action,
      payload: delivery.payload,
      deliveryId: delivery.deliveryId,
      replay: true
    });

    dependencies.logger.info("github webhook replay queued", {
      deliveryId: delivery.deliveryId,
      runId: delivery.runId,
      eventType: delivery.eventType,
      action: delivery.action
    });

    return {
      replayed: true,
      deliveryId: delivery.deliveryId,
      runId: delivery.runId,
      eventType: delivery.eventType,
      action: delivery.action
    };
  });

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

    if (deliveryId) {
      const record = await dependencies.webhookDeliveryStore.recordIfNew({
        deliveryId,
        source: "github",
        eventType: normalized.eventType,
        action: normalized.action,
        runId,
        payload: normalized.payload,
        receivedAt: new Date().toISOString()
      } satisfies StoredWebhookDelivery);

      if (record === "duplicate") {
        dependencies.logger.info("github webhook duplicate ignored", { eventType, deliveryId, runId });
        dependencies.metrics.incrementCounter(ACP_METRICS.webhooksGitHubDuplicate);

        return {
          accepted: true,
          duplicate: true,
          runId,
          deliveryId,
          eventType: normalized.eventType,
          mode: hasSecret ? "verified" : "unsigned-dev"
        };
      }
    }

    await enqueueGitHubWebhook(dependencies, {
      runId,
      eventType: normalized.eventType,
      action: normalized.action,
      payload: normalized.payload,
      deliveryId
    });

    dependencies.logger.info("github webhook accepted", {
      eventType: normalized.eventType,
      action: normalized.action,
      runId,
      deliveryId,
      mode: hasSecret ? "verified" : "unsigned-dev"
    });

    dependencies.metrics.incrementCounter(ACP_METRICS.webhooksGitHub);

    return {
      accepted: true,
      duplicate: false,
      runId,
      deliveryId,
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
