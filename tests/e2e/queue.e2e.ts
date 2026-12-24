import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { worker } from "./support/fake-worker.ts";
import { RIGHT, approve, escalate, startLoop, write, type Loop } from "./support/loop-harness.ts";
import { queue_helpers } from "./support/queue-helpers.ts";
import { advance_queue } from "../../apps/control-plane/src/lib/task-queue.ts";

vi.mock("../../apps/worker/src/adapters/resolve-adapter.ts", async () =>
  (await import("./support/fake-worker.ts")).fakeAdapterModule
);

let loop: Loop;
beforeEach(async () => {
  loop = await startLoop();
}, 30_000);
afterEach(() => loop.close());
const { add, run_of, states, tick } = queue_helpers(() => loop);

describe("the task queue", () => {
  it("runs tasks one after the other, in order", async () => {
    worker.edits = [write(RIGHT), write(`${RIGHT}// two\n`)];
    loop.verdicts.push(approve, approve);
    const [first, second] = [await add(), await add()];
    await advance_queue(loop.deps);
    await advance_queue(loop.deps);
    expect(await states()).toEqual({ [first]: "running", [second]: "waiting" });
    await tick();
    await tick();
    await tick();
    expect(await states()).toEqual({ [first]: "finished", [second]: "finished" });
    expect(worker.submissions).toHaveLength(2);
  }, 60_000);

  it("parks a task that needs the user, starts the next independent one, and goes on after the answer", async () => {
    worker.edits = [write(RIGHT), write(`${RIGHT}// other\n`), write(`${RIGHT}// answered\n`), write(`${RIGHT}// dependent\n`)];
    loop.verdicts.push(escalate("Which format?"), approve, approve, approve);
    const asks = await add();
    const dependent = await add({ after: asks });
    const independent = await add();
    await tick();
    await tick();
    await tick();
    expect(await states()).toEqual({ [asks]: "needs_me", [dependent]: "waiting", [independent]: "finished" });

    const { run } = await loop.run(await run_of(asks));
    await loop.post(`/human-requests/${run.waiting!.ref_id}/respond`, { action: "answer", answer_text: "CSV" });
    await tick();
    await tick();
    await tick();
    expect(await states()).toEqual({ [asks]: "finished", [dependent]: "finished", [independent]: "finished" });
    const base = ((await loop.run(await run_of(asks))).run.metadata.workspace as { head_commit: string }).head_commit;
    const workspace = (await loop.run(await run_of(dependent))).run.metadata.workspace as { base_commit: string };
    expect(workspace.base_commit).toBe(base);
  }, 90_000);

  it("does not start a task whose prerequisite failed", async () => {
    worker.state = "failed";
    const first = await add();
    const blocked = await add({ after: first });
    await tick();
    await tick();
    expect(await states()).toEqual({ [first]: "failed", [blocked]: "blocked" });
    expect(worker.submissions).toHaveLength(1);
  }, 60_000);

  it("starts a task once, even when the control plane stopped in between", async () => {
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(approve);
    await add();
    await Promise.all([advance_queue(loop.deps), advance_queue(loop.deps)]);
    // Stopped after choosing the run id, before saving the run.
    const run_id = await run_of((await loop.get("/queue"))[0].id);
    await loop.redis.del(`run-projection:${run_id}`);
    await advance_queue(loop.deps);
    await loop.drain();
    expect(worker.submissions).toHaveLength(1);
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 60_000);

  it("removes a waiting task but not a started one", async () => {
    const [first, second] = [await add(), await add()];
    await advance_queue(loop.deps);
    const remove = async (id: string) => (await loop.app.inject({ method: "DELETE", url: `/queue/${id}` })).statusCode;
    expect(await remove(second)).toBe(200);
    expect(await remove(first)).toBe(409);
    expect(await states()).toEqual({ [first]: "running" });
  }, 30_000);

  it.each([
    [{ acceptance_commands: [] }, "acceptance_commands"],
    [{ objective: "" }, "objective"],
    [{ policy: "no-such-policy" }, "no-such-policy"],
    [{ after: "no-such-task" }, "no-such-task"],
    [{ acceptance_command: "typo" }, "acceptance_command"]
  ])("refuses %j", async (wrong, reason) => {
    const { status, body } = await loop.post("/queue", {
      objective: "x", acceptance_commands: ["node test.js"], owner: "acme", repo: "demo", ...wrong
    });
    expect(status).toBe(400);
    expect(JSON.stringify(body)).toContain(reason);
    expect(await loop.get("/queue")).toEqual([]);
  });

  it("takes commands only from this machine, not from other websites", async () => {
    const payload = { objective: "x", acceptance_commands: ["node test.js"], owner: "acme", repo: "demo" };
    for (const headers of [{ host: "evil.example" }, { host: "localhost:3000", origin: "https://evil.example" }]) {
      expect((await loop.app.inject({ method: "POST", url: "/queue", headers, payload })).statusCode).toBe(403);
    }
    const task = { id: "t", objective: "x", targetRepository: { owner: "a", name: "b" }, workerAdapterId: "cursor-agent",
      policyProfile: "local-dev-policy", acceptance_commands: ["node test.js"] };
    const response = await loop.app.inject({ method: "POST", url: "/tasks", headers: { host: "evil.example" }, payload: task });
    expect(response.statusCode).toBe(403);
  });
});
