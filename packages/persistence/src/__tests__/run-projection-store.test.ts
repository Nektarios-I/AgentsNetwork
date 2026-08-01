import { describe, it, expect } from "vitest";
import { RunProjectionStore } from "../run-projection-store";

class FakeRedis {
  private map = new Map<string, string>();
  private zsets = new Map<string, Map<string, number>>();

  async set(key: string, value: string) {
    this.map.set(key, value);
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

describe("RunProjectionStore", () => {
  it("saves and loads a projection by run id", async () => {
    const redis = new FakeRedis() as any;
    const store = new RunProjectionStore(redis);

    const projection = {
      run: { id: "run-1", state: "completed" } as any,
      adapterRunId: "a-1",
      evidenceBundleId: "e-1",
      evidenceLevel: "partial",
      nextAction: "complete",
      workerSummary: "ok",
      events: [],
      updatedAt: new Date().toISOString()
    } as any;

    await store.save(projection);
    const loaded = await store.findByRunId("run-1");

    expect(loaded).toBeDefined();
    expect(loaded?.run.id).toBe("run-1");
    expect(loaded?.adapterRunId).toBe("a-1");
  });

  it("lists recent runs in reverse chronological order", async () => {
    const redis = new FakeRedis() as any;
    const store = new RunProjectionStore(redis);

    const older = {
      run: { id: "run-older", taskId: "task-1", adapterId: "copilot-pr", state: "completed" } as any,
      adapterRunId: "a-1",
      evidenceBundleId: "e-1",
      evidenceLevel: "partial",
      nextAction: "complete",
      workerSummary: "ok",
      events: [],
      updatedAt: "2026-07-14T10:00:00.000Z"
    } as any;

    const newer = {
      ...older,
      run: { id: "run-newer", taskId: "task-2", adapterId: "cursor-agent", state: "running" } as any,
      updatedAt: "2026-07-15T10:00:00.000Z"
    };

    await store.save(older);
    await store.save(newer);

    const listed = await store.listRecent(10);
    expect(listed.map((entry) => entry.id)).toEqual(["run-newer", "run-older"]);
  });

  it("persists task snapshots for restart durability", async () => {
    const redis = new FakeRedis() as any;
    const store = new RunProjectionStore(redis);

    const projection = {
      run: {
        id: "run-task-snapshot",
        taskId: "task-42",
        adapterId: "copilot-pr",
        state: "awaiting_human"
      } as any,
      task: {
        id: "task-42",
        objective: "keep snapshot",
        targetRepository: { owner: "o", name: "r" },
        workerAdapterId: "copilot-pr",
        policyProfile: "default-review-policy",
        evidenceRequirements: [],
        constraints: [],
        metadata: {}
      },
      adapterRunId: "a-42",
      evidenceBundleId: "e-42",
      evidenceLevel: "partial",
      nextAction: "await_human",
      workerSummary: "waiting for restart-safe human input",
      events: [],
      updatedAt: new Date().toISOString()
    } as any;

    await store.save(projection);
    const loaded = await store.findByRunId("run-task-snapshot");

    expect(loaded?.task).toBeDefined();
    expect(loaded?.task?.id).toBe("task-42");
    expect(loaded?.task?.objective).toBe("keep snapshot");
  });

  it("tolerates legacy projections without task snapshots", async () => {
    const redis = new FakeRedis() as any;
    const store = new RunProjectionStore(redis);

    await store.save({
      run: {
        id: "run-legacy",
        taskId: "task-legacy",
        adapterId: "copilot-pr",
        state: "completed",
        currentAttempt: 0
      } as any,
      adapterRunId: "a-legacy",
      evidenceBundleId: "e-legacy",
      evidenceLevel: "partial",
      nextAction: "complete",
      workerSummary: "legacy projection",
      events: [],
      updatedAt: new Date().toISOString()
    } as any);

    const listed = await store.listRecent(10);
    const legacy = listed.find((entry) => entry.id === "run-legacy");
    expect(legacy?.taskId).toBe("task-legacy");
    // M6 migration: missing risk_tier defaults to medium on read
    expect(legacy?.risk_tier).toBe("medium");
  });

  it("defaults missing risk_tier to medium when loading legacy projections", async () => {
    const redis = new FakeRedis() as any;
    const store = new RunProjectionStore(redis);

    await store.save({
      run: {
        id: "run-no-tier",
        taskId: "task-no-tier",
        adapterId: "copilot-pr",
        state: "awaiting_approval",
        currentAttempt: 0
      } as any,
      adapterRunId: "a-1",
      evidenceBundleId: "e-1",
      evidenceLevel: "partial",
      nextAction: "await_approval",
      workerSummary: "legacy no risk_tier",
      events: [],
      updatedAt: new Date().toISOString()
    } as any);

    const loaded = await store.findByRunId("run-no-tier");
    expect(loaded?.run.risk_tier).toBe("medium");
  });
});
