import type { HumanRequest } from "@acp/contracts";

type Redis = {
  set(key: string, value: string): Promise<unknown>;
  get(key: string): Promise<string | null | undefined>;
  zadd(key: string, score: number, member: string): Promise<unknown>;
  zrevrange(key: string, start: number, stop: number): Promise<string[]>;
  sadd(key: string, member: string): Promise<unknown>;
  smembers(key: string): Promise<string[]>;
};

export class HumanRequestStore {
  private readonly redis: Redis;
  private readonly indexKey = "human-request:index";

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async save(record: HumanRequest): Promise<void> {
    await this.redis.set(this.key(record.id), JSON.stringify(record));
    const score = Date.parse(record.created_at);
    await this.redis.zadd(this.indexKey, Number.isFinite(score) ? score : Date.now(), record.id);
    await this.redis.sadd(this.runIndexKey(record.run_id), record.id);
  }

  async findById(request_id: string): Promise<HumanRequest | undefined> {
    const raw = await this.redis.get(this.key(request_id));
    if (!raw) {
      return undefined;
    }
    return JSON.parse(raw) as HumanRequest;
  }

  async listByRunId(run_id: string): Promise<HumanRequest[]> {
    const ids = await this.redis.smembers(this.runIndexKey(run_id));
    const records: HumanRequest[] = [];
    for (const id of ids) {
      const record = await this.findById(id);
      if (record) {
        records.push(record);
      }
    }
    return records.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }

  async listRecent(limit = 20): Promise<HumanRequest[]> {
    const bounded = Math.min(Math.max(limit, 1), 100);
    const ids = await this.redis.zrevrange(this.indexKey, 0, bounded - 1);
    const records: HumanRequest[] = [];
    for (const id of ids) {
      const record = await this.findById(id);
      if (record) {
        records.push(record);
      }
    }
    return records;
  }

  async listOpen(limit = 50): Promise<HumanRequest[]> {
    const recent = await this.listRecent(Math.max(limit, 50));
    return recent.filter((record) => record.status === "open" || record.status === "deferred").slice(0, limit);
  }

  private key(request_id: string): string {
    return `human-request:${request_id}`;
  }

  private runIndexKey(run_id: string): string {
    return `human-request:run:${run_id}`;
  }
}
