type Redis = {
  set(key: string, value: string, ...args: unknown[]): Promise<unknown>;
  get(key: string): Promise<string | null | undefined>;
};

export interface AdapterRunRecord {
  adapterRunId: string;
  adapterId?: string;
  runId?: string;
  owner?: string;
  repo?: string;
  issueNumber?: number;
  issueUrl?: string;
  prNumber?: number;
  state?: string;
  lastFollowupAt?: string;
  lastFollowupMode?: "live" | "stub";
  lastFollowupPreview?: string;
}

export class AdapterRunRecordStore {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async save(record: AdapterRunRecord): Promise<void> {
    await this.redis.set(this.key(record.adapterRunId), JSON.stringify(record));
  }

  async get(adapterRunId: string): Promise<AdapterRunRecord | undefined> {
    const raw = await this.redis.get(this.key(adapterRunId));
    if (!raw) {
      return undefined;
    }

    return JSON.parse(raw) as AdapterRunRecord;
  }

  async patch(adapterRunId: string, patch: Partial<AdapterRunRecord>): Promise<AdapterRunRecord | undefined> {
    const existing = await this.get(adapterRunId);
    if (!existing) {
      if (!patch.adapterRunId) {
        return undefined;
      }

      const created: AdapterRunRecord = { adapterRunId, ...patch };
      await this.save(created);
      return created;
    }

    const updated = { ...existing, ...patch, adapterRunId };
    await this.save(updated);
    return updated;
  }

  private key(adapterRunId: string): string {
    return `adapter-run:${adapterRunId}`;
  }
}
