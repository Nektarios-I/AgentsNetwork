import { Redis } from "ioredis";
import { resolveWebhookDeliveryConfiguration } from "@acp/config-loader";
import { createInMemoryDatabase, EventRepository, RunRepository, TaskRepository } from "@acp/persistence";
import { RunProjectionStore, WebhookDeliveryStore } from "@acp/persistence";
import { createConsoleLogger, getProcessMetrics, type MetricRegistry, type StructuredLogger } from "@acp/observability";

export interface DependencyContainer {
  database: ReturnType<typeof createInMemoryDatabase>;
  taskRepository: TaskRepository;
  runRepository: RunRepository;
  eventRepository: EventRepository;
  runProjectionStore: RunProjectionStore;
  webhookDeliveryStore: WebhookDeliveryStore;
  redis: Redis;
  logger: StructuredLogger;
  metrics: MetricRegistry;
}

export function createDependencyContainer(redis: Redis): DependencyContainer {
  const logger = createConsoleLogger({ service: "control-plane" });
  const webhookDelivery = resolveWebhookDeliveryConfiguration();

  return {
    database: createInMemoryDatabase("control-plane"),
    taskRepository: new TaskRepository(),
    runRepository: new RunRepository(),
    eventRepository: new EventRepository(),
    runProjectionStore: new RunProjectionStore(redis),
    webhookDeliveryStore: new WebhookDeliveryStore(redis, webhookDelivery),
    redis,
    logger,
    metrics: getProcessMetrics()
  };
}
