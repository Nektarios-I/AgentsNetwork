type Redis = {
  set(key: string, value: string, ...args: string[]): Promise<string | null | undefined>;
  get(key: string): Promise<string | null | undefined>;
  zadd(key: string, score: number, member: string): Promise<unknown>;
  zrevrange(key: string, start: number, stop: number): Promise<string[]>;
};

const DEDUP_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface StoredWebhookDelivery {
  deliveryId: string;
  source: "github" | "cursor";
  eventType: string;
  action?: string;
  runId: string;
  payload: Record<string, unknown>;
  receivedAt: string;
}

export class WebhookDeliveryStore {
  private readonly redis: Redis;
  private readonly indexKey = "webhook:delivery:index";

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async recordIfNew(delivery: StoredWebhookDelivery): Promise<"new" | "duplicate"> {
    const dedupResult = await this.redis.set(
      this.dedupKey(delivery.deliveryId),
      delivery.receivedAt,
      "EX",
      String(DEDUP_TTL_SECONDS),
      "NX"
    );

    if (dedupResult !== "OK") {
      return "duplicate";
    }

    await this.redis.set(this.envelopeKey(delivery.deliveryId), JSON.stringify(delivery));
    const score = Date.parse(delivery.receivedAt);
    await this.redis.zadd(this.indexKey, Number.isFinite(score) ? score : Date.now(), delivery.deliveryId);

    return "new";
  }

  async findByDeliveryId(deliveryId: string): Promise<StoredWebhookDelivery | undefined> {
    const raw = await this.redis.get(this.envelopeKey(deliveryId));
    if (!raw) {
      return undefined;
    }

    return JSON.parse(raw) as StoredWebhookDelivery;
  }

  async listRecent(limit = 20): Promise<StoredWebhookDelivery[]> {
    const boundedLimit = Math.min(Math.max(limit, 1), 100);
    const deliveryIds = await this.redis.zrevrange(this.indexKey, 0, boundedLimit - 1);
    const deliveries: StoredWebhookDelivery[] = [];

    for (const deliveryId of deliveryIds) {
      const delivery = await this.findByDeliveryId(deliveryId);
      if (delivery) {
        deliveries.push(delivery);
      }
    }

    return deliveries;
  }

  private dedupKey(deliveryId: string): string {
    return `webhook:dedup:${deliveryId}`;
  }

  private envelopeKey(deliveryId: string): string {
    return `webhook:envelope:${deliveryId}`;
  }
}
