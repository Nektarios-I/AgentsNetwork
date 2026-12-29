import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { worker } from "../e2e/support/fake-worker.ts";
import { RIGHT, approve, escalate, startLoop, write, type Loop } from "../e2e/support/loop-harness.ts";
import { queue_helpers } from "../e2e/support/queue-helpers.ts";
import { advance_queue } from "../../apps/control-plane/src/lib/task-queue.ts";

vi.mock("../../apps/worker/src/adapters/resolve-adapter.ts", async () => (await import("../e2e/support/fake-worker.ts")).fakeAdapterModule);

let loop: Loop;
beforeEach(async () => {
  loop = await startLoop();
});
afterEach(() => loop.close());
const { add, run_of, states, tick } = queue_helpers(() => loop);
const remove = async (id: string) => (await loop.app.inject({ method: "DELETE", url: `/queue/${id}` })).statusCode;
const ticks = async (count: number) => {
  for (let index = 0; index < count; index += 1) {
    await tick();
  }
};

it("removes a finished task; its dependents still start from its result", async () => {
  worker.edits = [write(RIGHT), write(`${RIGHT}// second\n`), write(`${RIGHT}// third\n`)];
  loop.verdicts.push(approve, approve, approve);
  const first = await add();
  while ((await states())[first] !== "finished") {
    await advance_queue(loop.deps);
    await loop.drain();
    await tick();
  }
  const run_id = await run_of(first);
  const done = (await loop.run(run_id)).run.metadata.workspace as { head_commit: string; branch: string };
  // Added after the first finished, and nothing starts it before the removal.
  const second = await add({ after: first });
  const third = await add({ after: second });
  expect(await remove(first)).toBe(200);
  expect(Object.keys(await states())).toEqual([second, third]);
  expect((await loop.run(run_id)).run.state).toBe("completed");
  await ticks(5);
  expect(await states()).toEqual({ [second]: "finished", [third]: "finished" });
  const { metadata } = (await loop.run(await run_of(second))).run;
  expect((metadata.workspace as { base_commit: string }).base_commit).toBe(done.head_commit);
  expect(metadata.base_branch).toBe(done.branch);
}, 120_000);

it("removes a failed task; its dependents stay blocked", async () => {
  worker.state = "failed";
  const first = await add();
  const second = await add({ after: first });
  await ticks(2);
  expect((await states())[first]).toBe("failed");
  expect(await remove(first)).toBe(200);
  await ticks(2);
  expect(await states()).toEqual({ [second]: "blocked" });
  expect(worker.submissions).toHaveLength(1);
});

it("refuses running tasks and tasks that wait for the user", async () => {
  worker.edits = [write(RIGHT)];
  loop.verdicts.push(escalate("Which format?"));
  const first = await add();
  await advance_queue(loop.deps);
  expect(await remove(first)).toBe(409);
  await ticks(2);
  expect((await states())[first]).toBe("needs_me");
  expect(await remove(first)).toBe(409);
  const waiting = await add({ after: first });
  expect(await remove(waiting)).toBe(200);
  expect(await remove("queue-none")).toBe(404);
});
