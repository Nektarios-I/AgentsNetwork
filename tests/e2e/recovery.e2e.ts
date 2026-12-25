import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { worker } from "./support/fake-worker.ts";
import { RIGHT, approve, requestChanges, startLoop, write, type Loop } from "./support/loop-harness.ts";
import { sweep_runs } from "../../apps/worker/src/maintenance.ts";
import { AdapterRunRecordStore } from "../../packages/persistence/src/index.ts";

vi.mock("../../apps/worker/src/adapters/resolve-adapter.ts", async () =>
  (await import("./support/fake-worker.ts")).fakeAdapterModule
);

let loop: Loop;
beforeEach(async () => {
  loop = await startLoop();
}, 30_000);
afterEach(() => loop.close());

const task_job = async (run_id: string) => {
  const { task } = await loop.run(run_id);
  return { runId: run_id, taskId: task!.id, task };
};
const sweep = (idle_ms = 0) =>
  sweep_runs({
    store: loop.deps.runProjectionStore,
    records: new AdapterRunRecordStore(loop.redis),
    redis: loop.redis,
    logger: loop.deps.logger,
    idle_ms
  });
/** What is left when ACP stops between saving a run and queueing its next job. */
const lose_jobs = async () => {
  const keys = await loop.redis.keys("bull:*");
  if (keys.length > 0) {
    await loop.redis.del(...keys);
  }
};

describe("retries (H12)", () => {
  it("asks for the review again after a temporary provider error, without new work", async () => {
    worker.edits = [write(RIGHT)];
    loop.hooks.review_errors = [503];
    loop.verdicts.push(approve);
    const run_id = await loop.submit();
    await loop.drain();
    expect(loop.prompts).toHaveLength(2);
    expect(worker.submissions).toHaveLength(1);
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 60_000);

  it("asks the user when the provider stays unavailable", async () => {
    worker.edits = [write(RIGHT)];
    loop.hooks.review_errors = [503, 503, 503, 503, 503];
    const run_id = await loop.submit();
    await loop.drain();
    expect(loop.prompts).toHaveLength(3);
    expect((await loop.run(run_id)).run.state).toBe("awaiting_human");
  }, 60_000);

  it("does not retry a submission that failed, because the work may have started", async () => {
    worker.before_return = (step) => {
      if (step === "submit") {
        throw new Error("connection reset");
      }
    };
    const run_id = await loop.submit();
    await loop.drain();
    expect(worker.submissions).toHaveLength(1);
    expect((await loop.run(run_id)).run.state).toBe("failed");
  }, 60_000);
});

describe("lost jobs (H11)", () => {
  it.each(["queued", "waiting_for_external_event", "remediation_requested"])(
    "a run left in %s goes on",
    async (state) => {
      worker.edits = [write(RIGHT), write(`${RIGHT}// fixed\n`)];
      const run_id = await loop.submit();
      if (state === "waiting_for_external_event") {
        worker.state = "running";
        loop.verdicts.push(approve);
      } else if (state === "remediation_requested") {
        loop.verdicts.push(requestChanges(), approve);
      } else {
        loop.verdicts.push(approve);
      }
      if (state !== "queued") {
        await loop.deliver("run-task", await task_job(run_id));
      }
      expect((await loop.run(run_id)).run.state).toBe(state);
      await lose_jobs();
      worker.state = "completed";

      await sweep(60_000);
      expect(await loop.drain()).toBe(0);
      await sweep();
      await sweep();
      await loop.drain();
      expect((await loop.run(run_id)).run.state).toBe("completed");
      expect(worker.submissions).toHaveLength(1);
      expect(worker.followups.length).toBeLessThanOrEqual(1);
    },
    60_000
  );

  it("leaves a run alone that nobody touched for a long time", async () => {
    const run_id = await loop.submit();
    await lose_jobs();
    const old = new Date(Date.now() - 8 * 24 * 3_600_000).toISOString();
    await loop.deps.runProjectionStore.update(run_id, (current) => ({ ...current, updatedAt: old }));
    await sweep();
    expect(await loop.drain()).toBe(0);
    expect(worker.submissions).toHaveLength(0);
  }, 30_000);

  it("keeps both changes when two writers save the same run", async () => {
    const run_id = await loop.submit();
    const { events } = await loop.run(run_id);
    await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        loop.deps.runProjectionStore.appendEvents(run_id, [{ ...events[0]!, id: `event-${index}` }])
      )
    );
    expect((await loop.run(run_id)).events).toHaveLength(events.length + 10);
  }, 30_000);
});

describe("time limit", () => {
  it("fails the run and stops the worker", async () => {
    vi.stubEnv("ACP_RUN_TIME_LIMIT_MS", "1");
    worker.state = "running";
    const run_id = await loop.submit();
    await loop.deliver("run-task", await task_job(run_id));
    await new Promise((done) => setTimeout(done, 20));
    await sweep();
    const projection = await loop.run(run_id);
    expect(projection.run.state).toBe("failed");
    expect(projection.workerSummary).toContain("time limit");
    expect(worker.cancelled).toEqual([projection.adapterRunId]);
  }, 60_000);

  it("does not count the time spent waiting for the user", async () => {
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(approve);
    const run_id = await loop.submit({ risk_tier: "high" });
    await loop.drain();
    const { run } = await loop.run(run_id);
    await loop.redis.set(
      `run-projection:${run_id}`,
      JSON.stringify({ ...(await loop.run(run_id)), run: { ...run, metadata: { ...run.metadata, deadline_at: "2020-01-01T00:00:00.000Z" } } })
    );
    await sweep();
    expect((await loop.run(run_id)).run.state).toBe("awaiting_approval");
    await loop.post(`/approvals/${run.waiting!.ref_id}/decide`, { decision: "request_changes", comment: "More" });
    loop.verdicts.push(approve);
    await sweep();
    expect((await loop.run(run_id)).run.state).toBe("remediation_requested");
  }, 60_000);
});

describe("webhooks after a restart (H10)", () => {
  it("resume a waiting run although the control plane has forgotten its task", async () => {
    worker.edits = [write(RIGHT)];
    worker.state = "running";
    loop.verdicts.push(approve);
    const run_id = await loop.submit();
    await loop.deliver("run-task", await task_job(run_id));
    await lose_jobs();
    vi.spyOn(loop.deps.taskRepository, "findById").mockReturnValue(undefined);
    expect((await loop.post("/webhooks/cursor", { runId: run_id, status: "finished" })).status).toBe(200);
    await loop.drain();
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 60_000);
});
