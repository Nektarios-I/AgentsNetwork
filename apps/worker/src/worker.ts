import { Worker, QueueEvents } from "bullmq";
import Redis from "ioredis";
import {
  createRunTaskQueue,
  createReviewTaskQueue,
  runTaskQueueName,
  reviewTaskQueueName,
  syncEventsQueueName
} from "@acp/worker-queues";
import { RunProjectionStore } from "@acp/persistence";
import { createSyncEventsQueue } from "./queues/sync-events.queue";
import { processRunTask } from "./processors/run-task.processor";
import { processReviewTask } from "./processors/review-task.processor";
import { processSyncEventsTask } from "./processors/sync-events.processor";

const REDIS_URL = process.env.ACP_REDIS_URL || "redis://localhost:6379";

const redis = new Redis(REDIS_URL, { maxRetriesPerRequest: null });
const runProjectionStore = new RunProjectionStore(redis);

const runTaskQueueEvents = new QueueEvents(runTaskQueueName, { connection: redis });
const reviewTaskQueueEvents = new QueueEvents(reviewTaskQueueName, { connection: redis });
const syncEventsQueueEvents = new QueueEvents(syncEventsQueueName, { connection: redis });

export async function startWorker() {
  console.log("[worker] connecting to Redis at", REDIS_URL);

  await redis.ping();
  console.log("[worker] Redis connection OK");

  createRunTaskQueue(redis);
  createReviewTaskQueue(redis);
  createSyncEventsQueue(redis);

  const runTaskWorker = new Worker(runTaskQueueName, (job) => processRunTask(job, runProjectionStore), { connection: redis });
  const reviewTaskWorker = new Worker(reviewTaskQueueName, processReviewTask, { connection: redis });
  const syncEventsWorker = new Worker(syncEventsQueueName, processSyncEventsTask, { connection: redis });

  runTaskWorker.on("completed", (job) => {
    console.log(`[worker] run-task ${job.id} completed`);
  });

  reviewTaskWorker.on("completed", (job) => {
    console.log(`[worker] review-task ${job.id} completed`);
  });

  syncEventsWorker.on("completed", (job) => {
    console.log(`[worker] sync-events ${job.id} completed`);
  });

  for (const [name, events] of [
    [runTaskQueueName, runTaskQueueEvents],
    [reviewTaskQueueName, reviewTaskQueueEvents],
    [syncEventsQueueName, syncEventsQueueEvents]
  ] as const) {
    events.on("failed", ({ jobId, failedReason }) => {
      console.error(`[queue-events] ${name} job ${jobId} failed: ${failedReason}`);
    });
  }

  console.log("[worker] ready to process run-task, review-task, and sync-events queues");

  process.on("SIGTERM", async () => {
    console.log("[worker] shutting down...");
    await runTaskWorker.close();
    await reviewTaskWorker.close();
    await syncEventsWorker.close();
    await runTaskQueueEvents.close();
    await reviewTaskQueueEvents.close();
    await syncEventsQueueEvents.close();
    await redis.quit();
    process.exit(0);
  });
}

