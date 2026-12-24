import type { QueueEntry } from "@acp/contracts";

type Redis = {
  hset(key: string, field: string, value: string): Promise<unknown>;
  hdel(key: string, field: string): Promise<unknown>;
  hvals(key: string): Promise<string[]>;
};

export class QueueStore {
  private readonly redis: Redis;
  private readonly key = "task-queue";

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async save(entry: QueueEntry): Promise<void> {
    await this.redis.hset(this.key, entry.id, JSON.stringify(entry));
  }

  async remove(id: string): Promise<void> {
    await this.redis.hdel(this.key, id);
  }

  /** In the order in which they were added. */
  async list(): Promise<QueueEntry[]> {
    const entries = (await this.redis.hvals(this.key)).map((raw) => JSON.parse(raw) as QueueEntry);
    return entries.sort((a, b) => a.added_at.localeCompare(b.added_at) || a.id.localeCompare(b.id));
  }
}
