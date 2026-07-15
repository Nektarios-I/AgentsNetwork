import { describe, expect, it } from "vitest";
import { WebhookDeliveryStore } from "../webhook-delivery-store.ts";

class FakeRedis {
  private map = new Map<string, string>();
  private zsets = new Map<string, Map<string, number>>();

  async set(key: string, value: string, ...args: string[]) {
    const nx = args.includes("NX");
    if (nx && this.map.has(key)) {
      return null;
    }

    this.map.set(key, value);
    return "OK";
  }

  async get(key: string) {
    return this.map.get(key);
  }

  async zadd(key: string, score: number, member: string) {
    const zset = this.zsets.get(key) ?? new Map<string, number>();
    zset.set(member, score);
    this.zsets.set(key, zset);
  }

  async zrevrange(key: string, start: number, stop: number) {
    const zset = this.zsets.get(key);
    if (!zset) {
      return [];
    }

    return [...zset.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(start, stop + 1)
      .map(([member]) => member);
  }
}

describe("WebhookDeliveryStore", () => {
  it("records a new delivery once and rejects duplicates", async () => {
    const store = new WebhookDeliveryStore(new FakeRedis() as never);
    const delivery = {
      deliveryId: "delivery-1",
      source: "github" as const,
      eventType: "check_run",
      action: "completed",
      runId: "run-1",
      payload: { check_run: { name: "ci", conclusion: "success" } },
      receivedAt: new Date().toISOString()
    };

    expect(await store.recordIfNew(delivery)).toBe("new");
    expect(await store.recordIfNew(delivery)).toBe("duplicate");
  });

  it("lists recent deliveries and supports lookup for replay", async () => {
    const store = new WebhookDeliveryStore(new FakeRedis() as never);
    const first = {
      deliveryId: "delivery-a",
      source: "github" as const,
      eventType: "check_run",
      runId: "run-a",
      payload: {},
      receivedAt: "2026-07-15T10:00:00.000Z"
    };
    const second = {
      deliveryId: "delivery-b",
      source: "github" as const,
      eventType: "check_suite",
      runId: "run-b",
      payload: {},
      receivedAt: "2026-07-15T11:00:00.000Z"
    };

    await store.recordIfNew(first);
    await store.recordIfNew(second);

    const listed = await store.listRecent(10);
    expect(listed.map((entry) => entry.deliveryId)).toEqual(["delivery-b", "delivery-a"]);

    const loaded = await store.findByDeliveryId("delivery-a");
    expect(loaded?.runId).toBe("run-a");
    expect(loaded?.eventType).toBe("check_run");
  });
});
