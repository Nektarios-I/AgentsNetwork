import { describe, expect, it } from "vitest";
import type { UsageRecord } from "@acp/contracts";
import { UsageStore } from "../usage-store.ts";

class MemoryRedis {
  private readonly values = new Map<string, string>();
  private readonly zsets = new Map<string, Map<string, number>>();
  private readonly sets = new Map<string, Set<string>>();

  async set(key: string, value: string): Promise<"OK"> {
    this.values.set(key, value);
    return "OK";
  }

  async get(key: string): Promise<string | null> {
    return this.values.get(key) ?? null;
  }

  async setnx(key: string, value: string): Promise<number> {
    if (this.values.has(key)) {
      return 0;
    }
    this.values.set(key, value);
    return 1;
  }

  async expire(_key: string, _seconds: number): Promise<number> {
    return 1;
  }

  async zadd(key: string, score: number, member: string): Promise<number> {
    const set = this.zsets.get(key) ?? new Map<string, number>();
    set.set(member, score);
    this.zsets.set(key, set);
    return 1;
  }

  async zrevrange(key: string, start: number, stop: number): Promise<string[]> {
    const set = this.zsets.get(key) ?? new Map<string, number>();
    const ordered = [...set.entries()].sort((a, b) => b[1] - a[1]).map(([member]) => member);
    const end = stop < 0 ? ordered.length : stop + 1;
    return ordered.slice(start, end);
  }

  async sadd(key: string, member: string): Promise<number> {
    const set = this.sets.get(key) ?? new Set<string>();
    set.add(member);
    this.sets.set(key, set);
    return 1;
  }

  async smembers(key: string): Promise<string[]> {
    return [...(this.sets.get(key) ?? new Set<string>())];
  }
}

describe("UsageStore", () => {
  it("persists usage and aggregates without inventing cost", async () => {
    const store = new UsageStore(new MemoryRedis());
    const record: UsageRecord = {
      id: "usage-1",
      provider: "perplexity",
      tool: "reviewer",
      task_id: "t1",
      run_id: "r1",
      total_tokens: 42,
      request_count: 1,
      source: "provider_reported",
      estimation_confidence: "high",
      recorded_at: new Date().toISOString()
    };
    await store.save(record);
    const listed = await store.listByRunId("r1");
    expect(listed).toHaveLength(1);
    const aggregate = await store.aggregateByRunId("r1", "t1");
    expect(aggregate.total_tokens).toBe(42);
    expect(aggregate.cost_usd).toBeUndefined();
  });

  it("claims submit fingerprints once", async () => {
    const store = new UsageStore(new MemoryRedis());
    const first = await store.claimSubmitFingerprint("fp-1", "run-a");
    const second = await store.claimSubmitFingerprint("fp-1", "run-b");
    expect(first.claimed).toBe(true);
    expect(second.claimed).toBe(false);
    expect(second.existing_run_id).toBe("run-a");
  });
});
