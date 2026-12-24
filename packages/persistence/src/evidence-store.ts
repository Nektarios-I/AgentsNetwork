import type { EvidenceBundle } from "@acp/contracts";

type Redis = {
  set(key: string, value: string): Promise<unknown>;
  get(key: string): Promise<string | null | undefined>;
};

/** Keeps the reviewed evidence, so it can be shown and re-evaluated without collecting it again. */
export class EvidenceStore {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async save(bundle: EvidenceBundle): Promise<void> {
    await this.redis.set(this.key(bundle.id), JSON.stringify(bundle));
  }

  async findById(id: string): Promise<EvidenceBundle | undefined> {
    const raw = await this.redis.get(this.key(id));
    return raw ? (JSON.parse(raw) as EvidenceBundle) : undefined;
  }

  private key(id: string): string {
    return `evidence:${id}`;
  }
}
