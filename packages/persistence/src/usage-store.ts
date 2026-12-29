import type { UsageAggregate, UsageRecord } from "@acp/contracts";
import { aggregate_usage_records, empty_usage_aggregate } from "@acp/contracts";

type Redis = {
  set(key: string, value: string): Promise<unknown>;
  get(key: string): Promise<string | null | undefined>;
  zadd(key: string, score: number, member: string): Promise<unknown>;
  zrevrange(key: string, start: number, stop: number): Promise<string[]>;
  sadd(key: string, member: string): Promise<unknown>;
  smembers(key: string): Promise<string[]>;
  setnx?(key: string, value: string): Promise<number>;
  expire?(key: string, seconds: number): Promise<unknown>;
};

export class UsageStore {
  private readonly redis: Redis;
  private readonly indexKey = "usage:index";

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async save(record: UsageRecord): Promise<void> {
    await this.redis.set(this.key(record.id), JSON.stringify(record));
    const score = Date.parse(record.recorded_at);
    await this.redis.zadd(this.indexKey, Number.isFinite(score) ? score : Date.now(), record.id);
    await this.redis.sadd(this.runIndexKey(record.run_id), record.id);
  }

  async findById(usage_id: string): Promise<UsageRecord | undefined> {
    const raw = await this.redis.get(this.key(usage_id));
    if (!raw) {
      return undefined;
    }
    return JSON.parse(raw) as UsageRecord;
  }

  async listByRunId(run_id: string): Promise<UsageRecord[]> {
    const ids = await this.redis.smembers(this.runIndexKey(run_id));
    const records: UsageRecord[] = [];
    for (const id of ids) {
      const record = await this.findById(id);
      if (record) {
        records.push(record);
      }
    }
    return records.sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));
  }

  async aggregateByRunId(run_id: string, task_id?: string): Promise<UsageAggregate> {
    const records = await this.listByRunId(run_id);
    if (records.length === 0) {
      return empty_usage_aggregate(run_id, task_id);
    }
    return aggregate_usage_records(run_id, records, task_id);
  }

  /**
   * Returns true when this fingerprint was newly claimed.
   * Returns false when an identical submit was already recorded (duplicate).
   */
  async claimSubmitFingerprint(
    fingerprint: string,
    run_id: string,
    ttl_seconds = 3600
  ): Promise<{ claimed: boolean; existing_run_id?: string }> {
    const key = this.fingerprintKey(fingerprint);
    if (typeof this.redis.setnx === "function") {
      const claimed = await this.redis.setnx(key, run_id);
      if (claimed === 1) {
        if (typeof this.redis.expire === "function") {
          await this.redis.expire(key, ttl_seconds);
        }
        return { claimed: true };
      }
      const existing = (await this.redis.get(key)) ?? undefined;
      return { claimed: false, existing_run_id: existing ?? undefined };
    }

    const existing = await this.redis.get(key);
    if (existing) {
      return { claimed: false, existing_run_id: existing };
    }
    await this.redis.set(key, run_id);
    return { claimed: true };
  }

  /** The new run takes the place of one that ended without a result. */
  async replaceSubmitFingerprint(fingerprint: string, run_id: string): Promise<void> {
    await this.redis.set(this.fingerprintKey(fingerprint), run_id);
    await this.redis.expire?.(this.fingerprintKey(fingerprint), 3600);
  }

  private key(usage_id: string): string {
    return `usage:${usage_id}`;
  }

  private runIndexKey(run_id: string): string {
    return `usage:run:${run_id}`;
  }

  private fingerprintKey(fingerprint: string): string {
    return `usage:submit-fingerprint:${fingerprint}`;
  }
}
