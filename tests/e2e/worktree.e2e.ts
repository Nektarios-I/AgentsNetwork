import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { worker } from "./support/fake-worker.ts";
import { RIGHT, approve, startLoop, write, type Loop } from "./support/loop-harness.ts";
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

const git = (...args: string[]) => execFileSync("git", args, { cwd: loop.root, encoding: "utf8" }).trim();
const sweep = () =>
  sweep_runs({
    store: loop.deps.runProjectionStore,
    records: new AdapterRunRecordStore(loop.redis),
    redis: loop.redis,
    logger: loop.deps.logger
  });
const workspace = async (run_id: string) =>
  (await loop.run(run_id)).run.metadata.workspace as { path: string; branch: string; removed_at?: string };

it("works on its own branch and leaves the user's folder alone", async () => {
  write("my unfinished work\n", "notes.txt")(loop.root);
  worker.edits = [write(RIGHT)];
  loop.verdicts.push(approve);
  const run_id = await loop.submit();
  await loop.drain();
  expect((await loop.run(run_id)).run.state).toBe("completed");
  expect(readFileSync(join(loop.root, "add.js"), "utf8")).not.toBe(RIGHT);
  expect(git("branch", "--show-current")).toBe("main");
  expect(loop.prompts[0]).not.toContain("my unfinished work");

  const { path, branch } = await workspace(run_id);
  await sweep();
  expect(git("show", `${branch}:add.js`)).toBe(RIGHT.trim());
  expect(git("rev-list", "--count", `main..${branch}`)).toBe("1");
  expect(existsSync(path)).toBe(false);
  expect((await workspace(run_id)).removed_at).toBeTruthy();
}, 60_000);

it("does not mix the changes of two runs at the same time", async () => {
  worker.state = "running";
  worker.edits = [write(`${RIGHT}// first\n`), write(`${RIGHT}// second\n`)];
  const runs = [await loop.submit(), await loop.submit()];
  for (const run_id of runs) {
    const { task } = await loop.run(run_id);
    await loop.deliver("run-task", { runId: run_id, taskId: task!.id, task });
  }
  worker.state = "completed";
  loop.verdicts.push(approve, approve);
  await loop.drain();
  expect(loop.prompts).toHaveLength(2);
  const holding = (text: string) => loop.prompts.filter((prompt) => prompt.includes(text));
  expect(holding("// first")).toHaveLength(1);
  expect(holding("// second")).toHaveLength(1);
  expect(holding("// first")[0]).not.toContain("// second");
}, 60_000);

it("prepares the folder first, and pays for nothing when that fails", async () => {
  vi.stubEnv("ACP_SETUP_COMMAND", 'node -e "process.exit(3)"');
  const run_id = await loop.submit();
  await loop.drain();
  const { run, workerSummary } = await loop.run(run_id);
  expect(run.state).toBe("failed");
  expect(workerSummary).toContain("ACP_SETUP_COMMAND");
  expect(worker.submissions).toHaveLength(0);
}, 60_000);

it("never commits files that may hold secrets", async () => {
  worker.edits = [(cwd) => [write(RIGHT)(cwd), write("KEY=1\n", ".env")(cwd)]];
  loop.verdicts.push(approve);
  const run_id = await loop.submit();
  await loop.drain();
  const { branch } = await workspace(run_id);
  await sweep();
  expect(git("ls-tree", "--name-only", branch).split("\n")).toEqual(["add.js", "test.js"]);
}, 60_000);
