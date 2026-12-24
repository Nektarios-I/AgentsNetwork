import type { FastifyInstance, FastifyRequest } from "fastify";
import { resolveIntegrationConfiguration } from "@acp/config-loader";
import {
  normalizeGitHubWebhookEvent,
  verifyWebhookSignature,
  type NormalizedGitHubWebhookEvent
} from "@acp/github-integration";
import { normalizeCursorWebhookEvent, resolveCursorDeliveryId } from "@acp/adapter-cursor-agent";
import { createSyncEventsQueue } from "@acp/worker-queues";
import { ACP_METRICS } from "@acp/observability";
import { GitHubPullRequestIndex, type StoredWebhookDelivery } from "@acp/persistence";
import type { Task } from "@acp/contracts";
import type { DependencyContainer } from "../server/dependency-container.ts";

async function resolveGitHubRunId(
  dependencies: DependencyContainer,
  event: NormalizedGitHubWebhookEvent
): Promise<string | undefined> {
  const { repository, runId, pullRequestNumbers } = event;
  if (!repository) {
    return runId;
  }

  const index = new GitHubPullRequestIndex(dependencies.redis);
  const pullRequests = pullRequestNumbers.map((number) => ({
    owner: repository.owner,
    repo: repository.name,
    number
  }));

  if (runId) {
    await Promise.all(pullRequests.map((pullRequest) => index.link(pullRequest, runId)));
    return runId;
  }

  for (const pullRequest of pullRequests) {
    const linked = await index.findRunId(pullRequest);
    if (linked) {
      return linked;
    }
  }

  return undefined;
}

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

async function enqueueCursorWebhook(
  dependencies: DependencyContainer,
  input: {
    runId: string;
    status: string;
    payload: Record<string, unknown>;
    task?: Task;
    deliveryId?: string;
    replay?: boolean;
  }
): Promise<void> {
  const syncEventsQueue = createSyncEventsQueue(dependencies.redis);
  await syncEventsQueue.add(
    input.replay ? "cursor-webhook-replay" : "cursor-webhook",
    {
      runId: input.runId,
      source: "cursor",
      eventType: input.status,
      payload: input.payload,
      task: input.task,
      deliveryId: input.deliveryId,
      replay: input.replay
    },
    input.deliveryId ? { jobId: `${input.replay ? "replay" : "cursor"}-${input.deliveryId}-${Date.now()}` } : undefined
  );
}

async function replayStoredDelivery(
  dependencies: DependencyContainer,
  delivery: StoredWebhookDelivery
): Promise<{ source: StoredWebhookDelivery["source"]; runId: string; eventType: string }> {
  if (delivery.source === "github") {
    await enqueueGitHubWebhook(dependencies, {
      runId: delivery.runId,
      eventType: delivery.eventType,
      action: delivery.action,
      payload: delivery.payload,
      deliveryId: delivery.deliveryId,
      replay: true
    });

    return {
      source: delivery.source,
      runId: delivery.runId,
      eventType: delivery.eventType
    };
  }

  const projection = await dependencies.runProjectionStore.findByRunId(delivery.runId);
  const task = projection?.task;

  await enqueueCursorWebhook(dependencies, {
    runId: delivery.runId,
    status: delivery.eventType,
    payload: delivery.payload,
    task,
    deliveryId: delivery.deliveryId,
    replay: true
  });

  return {
    source: delivery.source,
    runId: delivery.runId,
    eventType: delivery.eventType
  };
}

export function registerWebhooksRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  app.get<{ Querystring: { limit?: string; source?: string } }>("/webhooks/deliveries", async (request) => {
    const parsedLimit = Number.parseInt(request.query.limit ?? "20", 10);
    const limit = Number.isFinite(parsedLimit) ? parsedLimit : 20;
    const deliveries = await dependencies.webhookDeliveryStore.listRecent(limit);
    const source = request.query.source;

    const filtered =
      source === "github" || source === "cursor"
        ? deliveries.filter((delivery) => delivery.source === source)
        : deliveries;

    return {
      deliveries: filtered,
      count: filtered.length,
      retention: dependencies.webhookDeliveryStore.getRetentionOptions()
    };
  });

  app.post<{ Params: { deliveryId: string } }>("/webhooks/replay/:deliveryId", async (request, reply) => {
    const delivery = await dependencies.webhookDeliveryStore.findByDeliveryId(request.params.deliveryId);
    if (!delivery) {
      reply.code(404);
      return { message: `Webhook delivery ${request.params.deliveryId} not found.` };
    }

    const replayed = await replayStoredDelivery(dependencies, delivery);

    dependencies.logger.info("webhook replay queued", {
      deliveryId: delivery.deliveryId,
      source: delivery.source,
      runId: delivery.runId,
      eventType: delivery.eventType
    });

    return {
      replayed: true,
      deliveryId: delivery.deliveryId,
      ...replayed
    };
  });

  app.post<{ Params: { deliveryId: string } }>("/webhooks/github/replay/:deliveryId", async (request, reply) => {
    const delivery = await dependencies.webhookDeliveryStore.findByDeliveryId(request.params.deliveryId);
    if (!delivery || delivery.source !== "github") {
      reply.code(404);
      return { message: `GitHub webhook delivery ${request.params.deliveryId} not found.` };
    }

    const replayed = await replayStoredDelivery(dependencies, delivery);
    return {
      replayed: true,
      deliveryId: delivery.deliveryId,
      ...replayed
    };
  });

  app.post<{ Params: { deliveryId: string } }>("/webhooks/cursor/replay/:deliveryId", async (request, reply) => {
    const delivery = await dependencies.webhookDeliveryStore.findByDeliveryId(request.params.deliveryId);
    if (!delivery || delivery.source !== "cursor") {
      reply.code(404);
      return { message: `Cursor webhook delivery ${request.params.deliveryId} not found.` };
    }

    const replayed = await replayStoredDelivery(dependencies, delivery);
    return {
      replayed: true,
      deliveryId: delivery.deliveryId,
      ...replayed
    };
  });

  void app.register(async (scope) => {
    // A signature covers the bytes that were sent. Writing the parsed object again can change them.
    const raw_bodies = new WeakMap<FastifyRequest, Buffer>();
    scope.addContentTypeParser("application/json", { parseAs: "buffer" }, (request, body, done) => {
      raw_bodies.set(request, body as Buffer);
      try {
        done(null, body.length > 0 ? JSON.parse(body.toString("utf8")) : {});
      } catch {
        done(Object.assign(new Error("The body is not valid JSON."), { statusCode: 400 }));
      }
    });

    scope.post("/webhooks/github", async (request, reply) => {
      const integration = resolveIntegrationConfiguration();
      const signature = request.headers["x-hub-signature-256"];
      const eventTypeHeader = request.headers["x-github-event"];
      const deliveryIdHeader = request.headers["x-github-delivery"];
      const payloadObject = (request.body ?? {}) as Record<string, unknown>;
      const signatureHeader = Array.isArray(signature) ? signature[0] : signature;
      const eventType = Array.isArray(eventTypeHeader) ? eventTypeHeader[0] : eventTypeHeader ?? "unknown";
      const deliveryId = Array.isArray(deliveryIdHeader) ? deliveryIdHeader[0] : deliveryIdHeader;

      const hasSecret = Boolean(integration.github.webhookSecret);
      const isValid =
        hasSecret &&
        verifyWebhookSignature(integration.github.webhookSecret ?? "", raw_bodies.get(request) ?? "", signatureHeader);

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
      const runId = (await resolveGitHubRunId(dependencies, normalized)) ?? `webhook-${deliveryId ?? Date.now()}`;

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

    scope.post("/webhooks/cursor", async (request, reply) => {
      const integration = resolveIntegrationConfiguration();
      const signature = request.headers["x-cursor-signature-256"] ?? request.headers["x-acp-signature-256"];
      const payloadObject = (request.body ?? {}) as Record<string, unknown>;
      const signatureHeader = Array.isArray(signature) ? signature[0] : signature;

      const hasSecret = Boolean(integration.cursor.webhookSecret);
      const isValid =
        hasSecret &&
        verifyWebhookSignature(integration.cursor.webhookSecret ?? "", raw_bodies.get(request) ?? "", signatureHeader);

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

      const deliveryId = resolveCursorDeliveryId(request.headers, normalized);
      const record = await dependencies.webhookDeliveryStore.recordIfNew({
        deliveryId,
        source: "cursor",
        eventType: normalized.status,
        runId: normalized.runId,
        payload: normalized as unknown as Record<string, unknown>,
        receivedAt: new Date().toISOString()
      } satisfies StoredWebhookDelivery);

      if (record === "duplicate") {
        dependencies.logger.info("cursor webhook duplicate ignored", {
          runId: normalized.runId,
          deliveryId,
          status: normalized.status
        });
        dependencies.metrics.incrementCounter(ACP_METRICS.webhooksCursorDuplicate);

        return {
          accepted: true,
          duplicate: true,
          runId: normalized.runId,
          deliveryId,
          status: normalized.status,
          mode: hasSecret ? "verified" : "unsigned-dev"
        };
      }

      const projection = await dependencies.runProjectionStore.findByRunId(normalized.runId);
      const task = projection?.task;

      await enqueueCursorWebhook(dependencies, {
        runId: normalized.runId,
        status: normalized.status,
        payload: normalized as unknown as Record<string, unknown>,
        task,
        deliveryId
      });

      dependencies.logger.info("cursor webhook accepted", {
        runId: normalized.runId,
        status: normalized.status,
        deliveryId,
        mode: hasSecret ? "verified" : "unsigned-dev"
      });

      dependencies.metrics.incrementCounter(ACP_METRICS.webhooksCursor);

      return {
        accepted: true,
        duplicate: false,
        runId: normalized.runId,
        deliveryId,
        status: normalized.status,
        mode: hasSecret ? "verified" : "unsigned-dev"
      };
    });
  });
}
