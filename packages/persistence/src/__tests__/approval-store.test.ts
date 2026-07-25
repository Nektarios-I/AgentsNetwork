import { describe, expect, it } from "vitest";
import type { ApprovalRecord } from "@acp/contracts";
import { ApprovalStore } from "../approval-store.ts";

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

describe("ApprovalStore", () => {
  it("persists and reloads approval records by run", async () => {
    const store = new ApprovalStore(new MemoryRedis());
    const record: ApprovalRecord = {
      id: "approval-1",
      task_id: "task-1",
      run_id: "run-1",
      risk_tier: "high",
      action_proposal: { action_type: "complete_run", summary: "complete", details: {} },
      evidence_hash: "abc",
      requested_human_action: "Approve",
      status: "pending",
      created_at: new Date().toISOString(),
      audit_history: []
    };

    await store.save(record);
    const loaded = await store.findById("approval-1");
    expect(loaded?.risk_tier).toBe("high");
    const byRun = await store.listByRunId("run-1");
    expect(byRun).toHaveLength(1);
  });
});
