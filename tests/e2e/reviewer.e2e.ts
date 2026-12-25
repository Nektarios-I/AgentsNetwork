import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { worker } from "./support/fake-worker.ts";
import { RIGHT, approve, requestChanges, startLoop, write, type Loop } from "./support/loop-harness.ts";

const fresh = vi.hoisted(() => ({
  calls: [] as Array<{ prompt: string; cwd: string; model?: string; files: string }>,
  answers: [] as string[]
}));
vi.mock("../../packages/adapter-cursor-agent/src/fresh-agent.ts", () => ({
  ask_fresh_agent: async ({ prompt, cwd, model }: { prompt: string; cwd: string; model?: string }) => {
    fresh.calls.push({ prompt, cwd, model, files: readFileSync(join(cwd, "add.js"), "utf8").replaceAll("\r\n", "\n") });
    // Whatever this agent does to its copy must not reach the run.
    writeFileSync(join(cwd, "add.js"), "changed by the reviewer\n");
    return { text: fresh.answers.shift() ?? "", usage: { total_tokens: 7 } };
  }
}));
vi.mock("../../apps/worker/src/adapters/resolve-adapter.ts", async () =>
  (await import("./support/fake-worker.ts")).fakeAdapterModule
);

let loop: Loop;
beforeEach(async () => {
  Object.assign(fresh, { calls: [], answers: [] });
  loop = await startLoop();
}, 30_000);
afterEach(() => loop.close());

it("lets a new Cursor agent review a copy of the change", async () => {
  vi.stubEnv("ACP_REVIEWER", "cursor");
  vi.stubEnv("ACP_REVIEWER_MODEL", "some-model");
  worker.edits = [write(RIGHT), write(`${RIGHT}// fixed\n`)];
  fresh.answers = [`Here it is:\n${JSON.stringify(requestChanges())}`, JSON.stringify(approve)];
  const run_id = await loop.submit();
  await loop.drain();
  expect((await loop.run(run_id)).run.state).toBe("completed");
  expect(loop.prompts).toHaveLength(0);
  expect(fresh.calls.map(({ files }) => files)).toEqual([RIGHT, `${RIGHT}// fixed\n`]);
  expect(fresh.calls[0]!.model).toBe("some-model");
  expect(fresh.calls[0]!.prompt).toContain("skeptical code reviewer");
  expect(fresh.calls[0]!.prompt).toContain('"verdict"');
  expect(fresh.calls.some(({ cwd }) => existsSync(cwd))).toBe(false);
  const { records } = await loop.get(`/runs/${run_id}/usage`);
  expect(records.filter(({ tool }: { tool: string }) => tool === "reviewer")[0]).toMatchObject({ provider: "cursor", total_tokens: 7 });
}, 60_000);

it("never lets the stub reviewer approve real work", async () => {
  vi.stubEnv("ACP_PERPLEXITY_API_KEY", "");
  worker.edits = [write(RIGHT)];
  const run_id = await loop.submit();
  await loop.drain();
  const { run } = await loop.run(run_id);
  expect(run.state).toBe("awaiting_human");
  const question = await loop.get(`/human-requests/${run.waiting!.ref_id}`);
  expect(question.question).toContain("ACP_PERPLEXITY_API_KEY");
}, 60_000);

it("stops with a clear error when the reviewer is misspelled", async () => {
  vi.stubEnv("ACP_REVIEWER", "perplexty");
  const run_id = await loop.submit();
  await loop.drain();
  const { run, workerSummary } = await loop.run(run_id);
  expect(run.state).toBe("failed");
  expect(workerSummary).toContain("ACP_REVIEWER");
  expect(worker.submissions).toHaveLength(0);
}, 60_000);
