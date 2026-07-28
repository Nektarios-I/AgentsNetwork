import { Redis } from "ioredis";
import { resolveWebhookDeliveryConfiguration } from "@acp/config-loader";
import {
  ApprovalStore,
  createInMemoryDatabase,
  EventRepository,
  HumanRequestStore,
  RunProjectionStore,
  RunRepository,
  TaskRepository,
  UsageStore,
  WebhookDeliveryStore
} from "@acp/persistence";
import { createConsoleLogger, getProcessMetrics, type MetricRegistry, type StructuredLogger } from "@acp/observability";

export interface DependencyContainer {
  database: ReturnType<typeof createInMemoryDatabase>;
  taskRepository: TaskRepository;
  runRepository: RunRepository;
  eventRepository: EventRepository;
  runProjectionStore: RunProjectionStore;
  approvalStore: ApprovalStore;
  humanRequestStore: HumanRequestStore;
  usageStore: UsageStore;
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
    approvalStore: new ApprovalStore(redis),
    humanRequestStore: new HumanRequestStore(redis),
    usageStore: new UsageStore(redis),
    webhookDeliveryStore: new WebhookDeliveryStore(redis, webhookDelivery),
    redis,
    logger,
    metrics: getProcessMetrics()
  };
}
