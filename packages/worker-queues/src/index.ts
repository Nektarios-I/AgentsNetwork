import { Queue } from "bullmq";
import type Redis from "ioredis";

export interface RunTaskJobData {
  taskId: string;
  runId: string;
}

export interface ReviewTaskJobData {
  runId: string;
  evidenceBundleId: string;
}

export function createRunTaskQueue(connection: Redis): Queue<RunTaskJobData> {
  return new Queue<RunTaskJobData>("run-task", { connection });
}

export function createReviewTaskQueue(connection: Redis): Queue<ReviewTaskJobData> {
  return new Queue<ReviewTaskJobData>("review-task", { connection });
}

export const runTaskQueueName = "run-task";
export const reviewTaskQueueName = "review-task";
export const syncEventsQueueName = "sync-events";
