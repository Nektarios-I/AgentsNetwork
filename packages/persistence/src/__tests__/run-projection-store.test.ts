import { describe, it, expect } from "vitest";
import { RunProjectionStore } from "../run-projection-store";

class FakeRedis {
  private map = new Map<string, string>();
  async set(key: string, value: string) {
    this.map.set(key, value);
  }
  async get(key: string) {
    return this.map.get(key);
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
});
