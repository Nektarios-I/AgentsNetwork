import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { worker } from "./support/fake-worker.ts";
import { RIGHT, WRONG, approve, requestChanges, startLoop, write, type Loop } from "./support/loop-harness.ts";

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
const postponed = (queue: string) => loop.redis.zcard(`bull:${queue}:delayed`);

describe("the daily spending limit is checked before every paid call (H4)", () => {
  it("starts no worker, and goes on when there is money again", async () => {
    vi.stubEnv("ACP_DAILY_LIMIT_USD", "0.4");
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(approve);
    const run_id = await loop.submit();
    await loop.drain();
    expect(worker.submissions).toHaveLength(0);
    const waiting = await loop.run(run_id);
    expect(waiting.run.state).toBe("queued");
    expect(waiting.workerSummary).toContain("daily spending limit");
    expect(await postponed("run-task")).toBe(1);

    vi.stubEnv("ACP_DAILY_LIMIT_USD", "5");
    await loop.deliver("run-task", await task_job(run_id));
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 60_000);

  it("asks for no review", async () => {
    vi.stubEnv("ACP_DAILY_LIMIT_USD", "0.52");
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(approve);
    const run_id = await loop.submit();
    await loop.drain();
    expect(loop.prompts).toHaveLength(0);
    expect(await postponed("run-task")).toBe(1);

    vi.stubEnv("ACP_DAILY_LIMIT_USD", "5");
    await loop.deliver("run-task", await task_job(run_id));
    expect(worker.submissions).toHaveLength(1);
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 60_000);

  it("sends no fix request", async () => {
    vi.stubEnv("ACP_DAILY_LIMIT_USD", "1");
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(requestChanges());
    const run_id = await loop.submit();
    await loop.drain();
    expect(worker.followups).toHaveLength(0);
    expect((await loop.run(run_id)).run.state).toBe("remediation_requested");
    expect(await postponed("remediation")).toBe(1);
  }, 60_000);

  it("counts the reported cost instead of the estimate, for all runs together", async () => {
    // Two workers at 0.50 and two reviews reported at 0.01 fit; at the estimate of 0.05 they would not.
    vi.stubEnv("ACP_DAILY_LIMIT_USD", "1.06");
    for (const comment of ["one", "two"]) {
      worker.edits = [write(`${RIGHT}// ${comment}\n`)];
      loop.verdicts.push(approve);
      const run_id = await loop.submit();
      await loop.drain();
      expect((await loop.run(run_id)).run.state).toBe("completed");
    }
    await loop.submit();
    await loop.drain();
    expect(worker.submissions).toHaveLength(2);
  }, 60_000);
});

describe("limits per run (H4)", () => {
  const one_review = (more: object = {}) => ({
    metadata: { budget_overrides: { enabled: true, max_reviewer_calls_per_run: 1, ...more } }
  });

  it("completes when the last allowed review approves", async () => {
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(approve);
    const run_id = await loop.submit(one_review());
    await loop.drain();
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 60_000);

  it("asks before more work is paid for, and continues with the fix when allowed", async () => {
    worker.edits = [write(RIGHT), write(`${RIGHT}// fixed\n`)];
    loop.verdicts.push(requestChanges(), approve);
    const run_id = await loop.submit(one_review());
    await loop.drain();
    const { run } = await loop.run(run_id);
    expect(run.state).toBe("awaiting_human");
    expect(worker.followups).toHaveLength(0);
    await loop.post(`/human-requests/${run.waiting!.ref_id}/respond`, { action: "answer", selected_option_id: "continue" });
    await loop.drain();
    expect(worker.followups).toHaveLength(1);
    expect(worker.followups[0]).toContain("Convert to Number");
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 60_000);

  it.each([["escalate", "escalated"], ["cancel", "cancelled"]])("on exhaustion can %s", async (action, state) => {
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(requestChanges());
    const run_id = await loop.submit(one_review({ on_exhaustion: action }));
    await loop.drain();
    expect((await loop.run(run_id)).run.state).toBe(state);
    expect(worker.followups).toHaveLength(0);
  }, 60_000);

  it("limits the cost before the worker starts", async () => {
    const run_id = await loop.submit(one_review({ max_cost_usd_per_run: 0.3 }));
    await loop.drain();
    expect((await loop.run(run_id)).run.state).toBe("awaiting_human");
    expect(worker.submissions).toHaveLength(0);
  }, 60_000);

  it("asks about the same task again only while the first one is active or done", async () => {
    const objective = "Always the same objective";
    worker.state = "failed";
    await loop.submit({ objective });
    await loop.drain();
    worker.state = "completed";
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(approve);
    const again = await loop.submit({ objective });
    await loop.drain();
    expect((await loop.run(again)).run.state).toBe("completed");
    const third = await loop.submit({ objective });
    await loop.drain();
    expect((await loop.run(third)).run.state).toBe("awaiting_human");
  }, 60_000);
});

describe("no progress", () => {
  it("stops when fixes change nothing, however the reviewer words it", async () => {
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(...["one", "two", "three", "four", "five", "six"].map((text) => requestChanges(`Problem ${text}`)));
    const run_id = await loop.submit();
    await loop.drain();
    const { run, workerSummary } = await loop.run(run_id);
    expect(run.state).toBe("awaiting_human");
    expect(worker.followups).toHaveLength(2);
    expect(`${workerSummary} ${run.waiting?.reason}`).toContain("changed nothing");
  }, 60_000);

  it("stops when tests keep failing in the same way", async () => {
    worker.edits = Array.from({ length: 6 }, (_, index) => write(`${WRONG}// ${index}\n`));
    const run_id = await loop.submit();
    await loop.drain();
    expect((await loop.run(run_id)).run.state).toBe("awaiting_human");
    expect(worker.followups).toHaveLength(2);
    expect(loop.prompts).toHaveLength(0);
  }, 60_000);
});
