type Redis = {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string, ...args: unknown[]): Promise<unknown>;
};

/** Until when a provider's plan is used up. All runs share it, so that none of them tries in vain. */
export class ProviderPauseStore {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async pause(provider: string, until: string): Promise<void> {
    const remaining_ms = Date.parse(until) - Date.now();
    if (remaining_ms > 0) {
      await this.redis.set(this.key(provider), until, "PX", remaining_ms);
    }
  }

  async paused_until(provider: string): Promise<string | undefined> {
    const until = await this.redis.get(this.key(provider));
    return until && Date.parse(until) > Date.now() ? until : undefined;
  }

  private key(provider: string): string {
    return `provider-pause:${provider}`;
  }
}
