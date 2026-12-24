import { Worker, QueueEvents, type Job } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import { createRequire } from "node:module";
import { RunProjectionStore, AdapterRunRecordStore } from "@acp/persistence";
import { createConsoleLogger, getProcessMetrics, startMetricsServer, shutdownOpenTelemetry, withSpan, type StructuredLogger } from "@acp/observability";
import { sweep_runs } from "./maintenance.ts";
import { queueProcessors } from "./processors/index.ts";

const SWEEP_INTERVAL_MS = 30_000;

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

  const workers = queueProcessors.map(({ name, process }) => {
    const worker = new Worker(
      name,
      (job) =>
        withSpan(
          `bullmq.${name}`,
          {
            queue: name,
            jobId: job.id ?? "unknown",
            runId: job.data.runId ?? "unknown",
            taskId: job.data.taskId ?? "unknown"
          },
          () => process(job as Job<never>, runProjectionStore, adapterRunRecordStore, redis, createJobLogger(logger, name, job.id, job.data))
        ),
      { connection: bullMqConnection }
    );
    worker.on("completed", (job) => createJobLogger(logger, name, job.id, job.data).info(`${name} job completed`));
    return worker;
  });

  const queueEvents = queueProcessors.map(({ name }) => {
    const events = new QueueEvents(name, { connection: bullMqConnection });
    events.on("failed", ({ jobId, failedReason }) => {
      createJobLogger(logger, name, jobId).error("queue job failed", { failedReason });
    });
    return events;
  });

  logger.info("ready to process queues", { queues: queueProcessors.map(({ name }) => name) });

  // One after the other: a sweep can take longer than the interval.
  let sweeping: Promise<void> | undefined;
  const sweep = (): void => {
    sweeping ??= sweep_runs({ store: runProjectionStore, records: adapterRunRecordStore, redis, logger })
      .catch((error: unknown) => {
        logger.warn("sweep failed; trying again", { error: error instanceof Error ? error.message : String(error) });
      })
      .finally(() => {
        sweeping = undefined;
      });
  };
  sweep();
  const sweep_timer = setInterval(sweep, SWEEP_INTERVAL_MS);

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
    clearInterval(sweep_timer);
    await sweeping;
    await Promise.all(workers.map((worker) => worker.close()));
    await Promise.all(queueEvents.map((events) => events.close()));
    await redis.quit();
    await shutdownOpenTelemetry();
    process.exit(0);
  });
}
