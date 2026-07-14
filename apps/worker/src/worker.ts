import { Worker, QueueEvents } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import { createRequire } from "node:module";
import {
  createRunTaskQueue,
  createReviewTaskQueue,
  createSyncEventsQueue,
  createRemediationQueue,
  createAdapterPollQueue,
  runTaskQueueName,
  reviewTaskQueueName,
  syncEventsQueueName,
  remediationQueueName,
  adapterPollQueueName
} from "@acp/worker-queues";
import { RunProjectionStore, AdapterRunRecordStore } from "@acp/persistence";
import { createConsoleLogger, getProcessMetrics, startMetricsServer, ACP_METRICS, shutdownOpenTelemetry, withSpan, type StructuredLogger } from "@acp/observability";
import { processRunTask } from "./processors/run-task.processor.ts";
import { processReviewTask } from "./processors/review-task.processor.ts";
import { processSyncEventsTask } from "./processors/sync-events.processor.ts";
import { processRemediationTask } from "./processors/remediation.processor.ts";
import { processAdapterPoll } from "./processors/adapter-poll.processor.ts";

const require = createRequire(import.meta.url);
const Redis = require("ioredis") as typeof import("ioredis").default;

const logger = createConsoleLogger({ service: "worker" });

function asBullMqConnection(redis: InstanceType<typeof Redis>): ConnectionOptions {
  return redis as unknown as ConnectionOptions;
}

async function createConnectedRedis(redisUrl: string): Promise<InstanceType<typeof Redis>> {
  const redis = new Redis(redisUrl, {
    connectTimeout: 3000,
    maxRetriesPerRequest: null
  });

  await redis.ping();
  return redis;
}

function createJobLogger(baseLogger: StructuredLogger, queueName: string, jobId: string | undefined, data?: {
  runId?: string;
  taskId?: string;
}): StructuredLogger {
  return baseLogger.child({
    component: "queue-worker",
    queue: queueName,
    jobId,
    runId: data?.runId,
    taskId: data?.taskId,
    correlationId: data?.runId ?? jobId
  });
}

export async function startWorker(redisUrl: string): Promise<void> {
  logger.info("connecting to Redis", { redisUrl });

  const redis = await createConnectedRedis(redisUrl);
  const bullMqConnection = asBullMqConnection(redis);
  logger.info("Redis connection OK", { redisUrl });

  const runProjectionStore = new RunProjectionStore(redis);
  const adapterRunRecordStore = new AdapterRunRecordStore(redis);

  const runTaskQueueEvents = new QueueEvents(runTaskQueueName, { connection: bullMqConnection });
  const reviewTaskQueueEvents = new QueueEvents(reviewTaskQueueName, { connection: bullMqConnection });
  const syncEventsQueueEvents = new QueueEvents(syncEventsQueueName, { connection: bullMqConnection });
  const remediationQueueEvents = new QueueEvents(remediationQueueName, { connection: bullMqConnection });
  const adapterPollQueueEvents = new QueueEvents(adapterPollQueueName, { connection: bullMqConnection });

  createRunTaskQueue(redis);
  createReviewTaskQueue(redis);
  createSyncEventsQueue(redis);
  createRemediationQueue(redis);
  createAdapterPollQueue(redis);

  const runTaskWorker = new Worker(
    runTaskQueueName,
    (job) =>
      withSpan(
        "bullmq.run-task",
        {
          queue: runTaskQueueName,
          jobId: job.id ?? "unknown",
          runId: job.data.runId ?? "unknown",
          taskId: job.data.taskId ?? "unknown"
        },
        () =>
          processRunTask(
            job,
            runProjectionStore,
            adapterRunRecordStore,
            redis,
            createJobLogger(logger, runTaskQueueName, job.id, job.data)
          )
      ),
    { connection: bullMqConnection }
  );
  const reviewTaskWorker = new Worker(
    reviewTaskQueueName,
    (job) =>
      withSpan("bullmq.review-task", { queue: reviewTaskQueueName, jobId: job.id ?? "unknown" }, () =>
        processReviewTask(job)
      ),
    { connection: bullMqConnection }
  );
  const syncEventsWorker = new Worker(
    syncEventsQueueName,
    (job) =>
      withSpan(
        "bullmq.sync-events",
        {
          queue: syncEventsQueueName,
          jobId: job.id ?? "unknown",
          runId: job.data.runId ?? "unknown"
        },
        () =>
          processSyncEventsTask(
            job,
            runProjectionStore,
            adapterRunRecordStore,
            redis,
            createJobLogger(logger, syncEventsQueueName, job.id, job.data)
          )
      ),
    { connection: bullMqConnection }
  );
  const remediationWorker = new Worker(
    remediationQueueName,
    (job) =>
      withSpan(
        "bullmq.remediation",
        {
          queue: remediationQueueName,
          jobId: job.id ?? "unknown",
          runId: job.data.runId ?? "unknown"
        },
        () =>
          processRemediationTask(
            job,
            runProjectionStore,
            adapterRunRecordStore,
            redis,
            createJobLogger(logger, remediationQueueName, job.id, job.data)
          )
      ),
    { connection: bullMqConnection }
  );
  const adapterPollWorker = new Worker(
    adapterPollQueueName,
    (job) =>
      withSpan(
        "bullmq.adapter-poll",
        {
          queue: adapterPollQueueName,
          jobId: job.id ?? "unknown",
          runId: job.data.runId ?? "unknown"
        },
        () =>
          processAdapterPoll(
            job,
            runProjectionStore,
            adapterRunRecordStore,
            redis,
            createJobLogger(logger, adapterPollQueueName, job.id, job.data)
          )
      ),
    { connection: bullMqConnection }
  );

  runTaskWorker.on("completed", (job) => {
    createJobLogger(logger, runTaskQueueName, job.id, job.data).info("run-task job completed");
  });

  reviewTaskWorker.on("completed", (job) => {
    createJobLogger(logger, reviewTaskQueueName, job.id).info("review-task job completed");
  });

  syncEventsWorker.on("completed", (job) => {
    createJobLogger(logger, syncEventsQueueName, job.id).info("sync-events job completed");
  });

  remediationWorker.on("completed", (job) => {
    createJobLogger(logger, remediationQueueName, job.id).info("remediation job completed");
  });

  adapterPollWorker.on("completed", (job) => {
    createJobLogger(logger, adapterPollQueueName, job.id).info("adapter-poll job completed");
  });

  for (const [name, events] of [
    [runTaskQueueName, runTaskQueueEvents],
    [reviewTaskQueueName, reviewTaskQueueEvents],
    [syncEventsQueueName, syncEventsQueueEvents],
    [remediationQueueName, remediationQueueEvents],
    [adapterPollQueueName, adapterPollQueueEvents]
  ] as const) {
    events.on("failed", ({ jobId, failedReason }) => {
      createJobLogger(logger, name, jobId).error("queue job failed", { failedReason });
    });
  }

  logger.info("ready to process queues", {
    queues: [runTaskQueueName, reviewTaskQueueName, syncEventsQueueName, remediationQueueName, adapterPollQueueName]
  });

  const metricsPort = Number.parseInt(process.env.ACP_METRICS_PORT ?? "0", 10);
  if (metricsPort > 0) {
    const metricsHost = process.env.ACP_METRICS_HOST ?? "127.0.0.1";
    startMetricsServer({
      host: metricsHost,
      port: metricsPort,
      service: "worker",
      registry: getProcessMetrics()
    });
    logger.info("metrics server listening", { host: metricsHost, port: metricsPort, path: "/metrics" });
  }

  process.on("SIGTERM", async () => {
    logger.info("shutting down");
    await runTaskWorker.close();
    await reviewTaskWorker.close();
    await syncEventsWorker.close();
    await remediationWorker.close();
    await adapterPollWorker.close();
    await runTaskQueueEvents.close();
    await reviewTaskQueueEvents.close();
    await syncEventsQueueEvents.close();
    await remediationQueueEvents.close();
    await adapterPollQueueEvents.close();
    await redis.quit();
    await shutdownOpenTelemetry();
    process.exit(0);
  });
}
