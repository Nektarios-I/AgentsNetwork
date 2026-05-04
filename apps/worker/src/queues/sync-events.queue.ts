import { Queue } from "bullmq";
import type Redis from "ioredis";

export interface SyncEventsJobData {
  runId: string;
  source: string;
}

export function createSyncEventsQueue(connection: Redis): Queue<SyncEventsJobData> {
  return new Queue<SyncEventsJobData>("sync-events", { connection });
}
