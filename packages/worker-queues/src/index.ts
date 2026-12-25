import { Queue } from "bullmq";
import type { ConnectionOptions, QueueOptions } from "bullmq";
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

export interface CancelRunJobData {
  runId: string;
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

/** BullMQ takes any other object for settings and then connects to the default Redis of this machine. */
function asConnection(connection: RedisClient): ConnectionOptions {
  if (typeof (connection as { duplicate?: unknown }).duplicate !== "function") {
    throw new Error("A queue needs a real Redis connection.");
  }
  return connection as unknown as ConnectionOptions;
}

/**
 * Retries are safe, because every processor checks and saves the run's state before it
 * does something that must not happen twice.
 */
function queueOptions(connection: RedisClient): QueueOptions {
  return {
    connection: asConnection(connection),
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 20_000 },
      removeOnComplete: { count: 1_000 },
      removeOnFail: { count: 1_000 }
    }
  };
}

export function createRunTaskQueue(connection: RedisClient): Queue<RunTaskJobData> {
  return new Queue<RunTaskJobData>("run-task", queueOptions(connection));
}

export function createReviewTaskQueue(connection: RedisClient): Queue<ReviewTaskJobData> {
  return new Queue<ReviewTaskJobData>("review-task", queueOptions(connection));
}

export function createSyncEventsQueue(connection: RedisClient): Queue<SyncEventsJobData> {
  return new Queue<SyncEventsJobData>("sync-events", queueOptions(connection));
}

export function createRemediationQueue(connection: RedisClient): Queue<RemediationJobData> {
  return new Queue<RemediationJobData>("remediation", queueOptions(connection));
}

export function createAdapterPollQueue(connection: RedisClient): Queue<AdapterPollJobData> {
  return new Queue<AdapterPollJobData>("adapter-poll", queueOptions(connection));
}

/** Asks the worker process to stop the provider's work for a cancelled run. */
export function createCancelRunQueue(connection: RedisClient): Queue<CancelRunJobData> {
  return new Queue<CancelRunJobData>("cancel-run", queueOptions(connection));
}

export const runTaskQueueName = "run-task";
export const reviewTaskQueueName = "review-task";
export const syncEventsQueueName = "sync-events";
export const remediationQueueName = "remediation";
export const adapterPollQueueName = "adapter-poll";
export const cancelRunQueueName = "cancel-run";
