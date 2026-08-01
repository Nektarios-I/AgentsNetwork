import { describe, expect, it } from "vitest";
import { RunProjectionStore } from "../../packages/persistence/src/run-projection-store.ts";
import { processRunTask } from "../../apps/worker/src/processors/run-task.processor.ts";
import type { Task } from "@acp/contracts";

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

function baseTask(): Task {
  return {
    id: "task-wait",
    objective: "should not auto-progress while waiting",
    targetRepository: { owner: "o", name: "r" },
    workerAdapterId: "copilot-pr",
    policyProfile: "local-dev-policy",
    risk_tier: "high",
    evidenceRequirements: [],
    constraints: [],
    metadata: {},
    createdAt: new Date().toISOString()
  };
}

describe("M6 worker awaiting safety", () => {
  it("does not auto-progress when requeued while awaiting_approval", async () => {
    const redis = new MemoryRedis() as never;
    const store = new RunProjectionStore(redis);
    const task = baseTask();
    const now = new Date().toISOString();

    await store.save({
      run: {
        id: "run-wait-approval",
        taskId: task.id,
        adapterId: "copilot-pr",
        state: "awaiting_approval",
        currentAttempt: 0,
        risk_tier: "high",
        phase: "awaiting_approval",
        actor: "human",
        cycle: 0,
        waiting: { kind: "approval", ref_id: "approval-1" },
        createdAt: now,
        updatedAt: now,
        metadata: {}
      },
      task,
      adapterRunId: "adapter-1",
      evidenceBundleId: "e1",
      evidenceLevel: "sufficient",
      nextAction: "await_approval",
      workerSummary: "waiting for approval",
      events: [],
      updatedAt: now
    });

    const result = await processRunTask(
      {
        id: "job-1",
        data: { runId: "run-wait-approval", taskId: task.id, task }
      } as never,
      store,
      { findByAdapterRunId: async () => undefined, save: async () => undefined } as never,
      redis,
      {
        info: () => undefined,
        warn: () => undefined,
        error: () => undefined,
        child: () => ({
          info: () => undefined,
          warn: () => undefined,
          error: () => undefined
        })
      } as never
    );

    expect(result.status).toBe("waiting_for_human");
    expect(result.decision).toBe("await_approval");

    const projection = await store.findByRunId("run-wait-approval");
    expect(projection?.run.state).toBe("awaiting_approval");
    expect(projection?.run.waiting?.ref_id).toBe("approval-1");
  });

  it("does not auto-progress when requeued while awaiting_human", async () => {
    const redis = new MemoryRedis() as never;
    const store = new RunProjectionStore(redis);
    const task = baseTask();
    const now = new Date().toISOString();

    await store.save({
      run: {
        id: "run-wait-human",
        taskId: task.id,
        adapterId: "copilot-pr",
        state: "awaiting_human",
        currentAttempt: 1,
        risk_tier: "critical",
        phase: "awaiting_human",
        actor: "human",
        cycle: 1,
        waiting: { kind: "human", ref_id: "human-1" },
        createdAt: now,
        updatedAt: now,
        metadata: {}
      },
      task,
      adapterRunId: "adapter-1",
      evidenceBundleId: "e1",
      evidenceLevel: "sufficient",
      nextAction: "await_human",
      workerSummary: "waiting for human",
      events: [],
      updatedAt: now
    });

    const result = await processRunTask(
      {
        id: "job-2",
        data: { runId: "run-wait-human", taskId: task.id, task }
      } as never,
      store,
      { findByAdapterRunId: async () => undefined, save: async () => undefined } as never,
      redis,
      {
        info: () => undefined,
        warn: () => undefined,
        error: () => undefined,
        child: () => ({
          info: () => undefined,
          warn: () => undefined,
          error: () => undefined
        })
      } as never
    );

    expect(result.status).toBe("waiting_for_human");
    expect(result.decision).toBe("await_human");

    const projection = await store.findByRunId("run-wait-human");
    expect(projection?.run.state).toBe("awaiting_human");
    expect(projection?.run.waiting?.kind).toBe("human");
  });
});
