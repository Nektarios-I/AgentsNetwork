import type { Job, Queue } from "bullmq";
import type { Redis as RedisClient } from "ioredis";
import type { StructuredLogger } from "@acp/observability";
import type { AdapterRunRecordStore, RunProjectionStore } from "@acp/persistence";
import {
  createAdapterPollQueue,
  createCancelRunQueue,
  createRemediationQueue,
  createReviewTaskQueue,
  createRunTaskQueue,
  createSyncEventsQueue,
  adapterPollQueueName,
  cancelRunQueueName,
  remediationQueueName,
  reviewTaskQueueName,
  runTaskQueueName,
  syncEventsQueueName
} from "@acp/worker-queues";
import { processAdapterPoll } from "./adapter-poll.processor.ts";
import { processCancelRun } from "./cancel-run.processor.ts";
import { processRemediationTask } from "./remediation.processor.ts";
import { processReviewTask } from "./review-task.processor.ts";
import { processRunTask } from "./run-task.processor.ts";
import { processSyncEventsTask } from "./sync-events.processor.ts";

export interface QueueProcessor {
  name: string;
  queue: (redis: RedisClient) => Queue;
  process: (
    // Each queue has its own job data; BullMQ delivers the matching one.
    job: Job<never>,
    runs: RunProjectionStore,
    adapterRuns: AdapterRunRecordStore,
    redis: RedisClient,
    logger?: StructuredLogger
  ) => Promise<unknown>;
}

/** Every queue the worker serves. */
export const queueProcessors: QueueProcessor[] = [
  { name: runTaskQueueName, queue: createRunTaskQueue, process: processRunTask },
  { name: reviewTaskQueueName, queue: createReviewTaskQueue, process: (job) => processReviewTask(job) },
  { name: syncEventsQueueName, queue: createSyncEventsQueue, process: processSyncEventsTask },
  { name: remediationQueueName, queue: createRemediationQueue, process: processRemediationTask },
  { name: adapterPollQueueName, queue: createAdapterPollQueue, process: processAdapterPoll },
  { name: cancelRunQueueName, queue: createCancelRunQueue, process: processCancelRun }
];
