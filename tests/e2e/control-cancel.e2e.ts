import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { worker } from "./support/fake-worker.ts";
import { RIGHT, approve, startLoop, write, type Loop } from "./support/loop-harness.ts";

vi.mock("../../apps/worker/src/adapters/resolve-adapter.ts", async () =>
  (await import("./support/fake-worker.ts")).fakeAdapterModule
);

let loop: Loop;
beforeEach(async () => {
  loop = await startLoop();
}, 30_000);
afterEach(() => loop.close());

describe("cancel cancels (C6)", () => {
  it("stops the worker, and polling ends", async () => {
    worker.state = "running";
    const run_id = await loop.submit();
    const { task } = await loop.run(run_id);
    await loop.deliver("run-task", { runId: run_id, taskId: task!.id, task });
    expect((await loop.run(run_id)).run.state).toBe("waiting_for_external_event");

    expect((await loop.post(`/runs/${run_id}/cancel`)).body.state).toBe("cancelled");
    worker.state = "completed";
    await loop.drain();
    const projection = await loop.run(run_id);
    expect(worker.cancelled).toEqual([projection.adapterRunId]);
    expect(projection.run.state).toBe("cancelled");
    expect(projection.cancellation).toMatchObject({ worker_stopped: true });
    expect(loop.prompts).toHaveLength(0);
  }, 60_000);

  it("says so when the provider cannot stop its work", async () => {
    worker.state = "running";
    worker.can_stop = false;
    const run_id = await loop.submit();
    const { task } = await loop.run(run_id);
    await loop.deliver("run-task", { runId: run_id, taskId: task!.id, task });
    await loop.post(`/runs/${run_id}/cancel`);
    await loop.drain();
    const run = await loop.get(`/runs/${run_id}`);
    expect(run.cancellation).toMatchObject({ worker_stopped: false, message: "This provider cannot stop work." });
  }, 60_000);

  it("stops a worker that was starting while the run was cancelled", async () => {
    const run_id = await loop.submit();
    worker.before_return = async (step) => {
      if (step === "submit") {
        await loop.post(`/runs/${run_id}/cancel`);
      }
    };
    await loop.drain();
    expect((await loop.run(run_id)).run.state).toBe("cancelled");
    expect(worker.cancelled).toHaveLength(1);
    expect(loop.prompts).toHaveLength(0);
  }, 60_000);

  it("keeps a run cancelled when the approval arrives afterwards", async () => {
    worker.edits = [write(RIGHT)];
    const run_id = await loop.submit();
    loop.verdicts.push(approve);
    loop.hooks.before_review = () => loop.post(`/runs/${run_id}/cancel`);
    await loop.drain();
    expect(loop.prompts).toHaveLength(1);
    expect((await loop.run(run_id)).run.state).toBe("cancelled");
  }, 60_000);

  it("closes the open question of a cancelled run", async () => {
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(approve);
    const run_id = await loop.submit({ risk_tier: "high" });
    await loop.drain();
    expect((await loop.get("/attention")).count).toBe(1);
    await loop.post(`/runs/${run_id}/cancel`);
    expect((await loop.get("/attention")).count).toBe(0);
  }, 60_000);

  it("stops running tests", async () => {
    vi.stubEnv("ACP_TEST_COMMAND", 'node -e "setTimeout(() => {}, 40000)"');
    const run_id = await loop.submit();
    const { task } = await loop.run(run_id);
    const started = Date.now();
    const processing = loop.deliver("run-task", { runId: run_id, taskId: task!.id, task });
    await vi.waitFor(async () => expect((await loop.run(run_id)).run.state).toBe("collecting_evidence"), 20_000);
    await loop.post(`/runs/${run_id}/cancel`);
    await loop.deliver("cancel-run", { runId: run_id });
    await processing;
    expect(Date.now() - started).toBeLessThan(30_000);
    expect((await loop.run(run_id)).run.state).toBe("cancelled");
  }, 60_000);
});
