import { Queue } from "bullmq";
import type { Redis as RedisClient } from "ioredis";

export interface RunTaskJobData {
  taskId: string;
  runId: string;
}

export interface ReviewTaskJobData {
  runId: string;
  evidenceBundleId: string;
}

export function createRunTaskQueue(connection: RedisClient): Queue<RunTaskJobData> {
  return new Queue<RunTaskJobData>("run-task", { connection });
}

export function createReviewTaskQueue(connection: RedisClient): Queue<ReviewTaskJobData> {
  return new Queue<ReviewTaskJobData>("review-task", { connection });
}

export const runTaskQueueName = "run-task";
export const reviewTaskQueueName = "review-task";
export const syncEventsQueueName = "sync-events";
