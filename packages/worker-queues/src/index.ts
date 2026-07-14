import { Queue } from "bullmq";
import type { Redis as RedisClient } from "ioredis";
import type { Task } from "@acp/contracts";

export interface RunTaskJobData {
  taskId: string;
  runId: string;
  task: Task;
}

export interface ReviewTaskJobData {
  runId: string;
  evidenceBundleId: string;
}

export interface SyncEventsJobData {
  runId: string;
  source: string;
  eventType?: string;
  action?: string;
  payload?: Record<string, unknown>;
}

export function createRunTaskQueue(connection: RedisClient): Queue<RunTaskJobData> {
  return new Queue<RunTaskJobData>("run-task", { connection });
}

export function createReviewTaskQueue(connection: RedisClient): Queue<ReviewTaskJobData> {
  return new Queue<ReviewTaskJobData>("review-task", { connection });
}

export function createSyncEventsQueue(connection: RedisClient): Queue<SyncEventsJobData> {
  return new Queue<SyncEventsJobData>("sync-events", { connection });
}

export const runTaskQueueName = "run-task";
export const reviewTaskQueueName = "review-task";
export const syncEventsQueueName = "sync-events";
