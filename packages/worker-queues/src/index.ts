import { Queue } from "bullmq";
import type { Redis as RedisClient } from "ioredis";
import type { Task } from "@acp/contracts";

export interface RemediationJobData {
  runId: string;
  taskId: string;
  task: Task;
  adapterRunId: string;
  instructions: string;
  attempt: number;
}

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
  task?: Task;
  deliveryId?: string;
  replay?: boolean;
}

export interface AdapterPollJobData {
  runId: string;
  taskId: string;
  task: Task;
  adapterRunId: string;
  adapterId: string;
  pollAttempt: number;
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

export function createRemediationQueue(connection: RedisClient): Queue<RemediationJobData> {
  return new Queue<RemediationJobData>("remediation", { connection });
}

export function createAdapterPollQueue(connection: RedisClient): Queue<AdapterPollJobData> {
  return new Queue<AdapterPollJobData>("adapter-poll", { connection });
}

export const runTaskQueueName = "run-task";
export const reviewTaskQueueName = "review-task";
export const syncEventsQueueName = "sync-events";
export const remediationQueueName = "remediation";
export const adapterPollQueueName = "adapter-poll";
