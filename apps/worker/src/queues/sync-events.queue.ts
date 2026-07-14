import { Queue } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import type { Redis as RedisClient } from "ioredis";

export interface SyncEventsJobData {
  runId: string;
  source: string;
}

export function createSyncEventsQueue(connection: RedisClient): Queue<SyncEventsJobData> {
  return new Queue<SyncEventsJobData>("sync-events", {
    connection: connection as unknown as ConnectionOptions
  });
}
