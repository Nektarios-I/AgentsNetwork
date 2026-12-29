import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { worker } from "./support/fake-worker.ts";
import { RIGHT, WRONG, approve, escalate, startLoop, write, type Loop } from "./support/loop-harness.ts";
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
const { add, states, tick } = queue_helpers(() => loop);

describe("acceptance commands", () => {
  it("decide, and their failure goes back to the worker", async () => {
    vi.stubEnv("ACP_TEST_COMMAND", "");
    worker.edits = [write(WRONG), write(RIGHT)];
    loop.verdicts.push(approve);
    const id = await add();
    await tick();
    expect(worker.submissions[0]!.instructions).toContain("node test.js");
    expect(worker.followups).toHaveLength(1);
    expect(worker.followups[0]).toContain("wrong sum");
    expect(loop.prompts).toHaveLength(1);
    expect(await states()).toEqual({ [id]: "finished" });
  }, 60_000);

  it("do not pass when the worker changes a protected file", async () => {
    worker.edits = [(cwd) => [write(WRONG)(cwd), write("process.exit(0);\n", "test.js")(cwd)]];
    await add({ protected_paths: ["test.js"] });
    await advance_queue(loop.deps);
    await loop.drain();
    expect(loop.prompts).toHaveLength(0);
    expect(worker.followups[0]).toContain("test.js");
    expect(worker.followups[0]).toContain("protected");
  }, 60_000);
});

describe("the check-in", () => {
  it("shows what finished, failed, needs the user, and the cost", async () => {
    worker.edits = [write(RIGHT), write(`${RIGHT}// asks\n`)];
    loop.verdicts.push(approve, escalate("Which format?"));
    await add({ objective: "Good task" });
    await add({ objective: "Unclear task" });
    await tick();
    await tick();
    worker.state = "failed";
    await add({ objective: "Broken task" });
    await add({ objective: "Later task" });
    await tick();
    const check_in = await loop.get("/check-in");
    const titles = (group: string) => check_in[group].map((item: { objective: string }) => item.objective);
    expect(titles("finished")).toEqual(["Good task"]);
    expect(titles("needs_me")).toEqual(["Unclear task"]);
    expect(titles("failed")).toEqual(["Broken task"]);
    expect(titles("waiting")).toEqual(["Later task"]);
    expect(check_in.needs_me[0].question).toMatchObject({ kind: "human", text: "Which format?" });
    expect(check_in.needs_me[0].question.options.map(({ id }: { id: string }) => id)).toContain("cancel");
    expect(check_in.cost.today_usd).toBeCloseTo(1.52);
    expect(check_in.cost.daily_limit_usd).toBe(5);
    expect(check_in.cost.has_estimates).toBe(true);
    expect(check_in.finished[0].delivery).toMatchObject({ status: "skipped", error: expect.stringContaining("ACP_GITHUB_TOKEN") });
    expect(check_in.finished[0].cost_usd).toBeCloseTo(0.51);
  }, 90_000);
});
