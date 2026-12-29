import { rmSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { create_fake_claude, flag, limit_reached } from "../../packages/adapter-claude-code/src/__tests__/fake-claude.ts";
import { RIGHT, WRONG, approve, escalate, requestChanges, startLoop, type Loop } from "./support/loop-harness.ts";

// The real adapter and processes; only the `claude` command is replaced.
let loop: Loop;
let fake: ReturnType<typeof create_fake_claude>;
beforeEach(async () => {
  fake = create_fake_claude();
  loop = await startLoop({ FAKE_CLAUDE_DIR: fake.folder, ACP_CLAUDE_CODE_CLI_COMMAND: fake.command });
  vi.stubEnv("ACP_WORKSPACE_ROOT", loop.root);
  vi.stubEnv("ANTHROPIC_API_KEY", "not-a-real-key");
}, 30_000);
afterEach(async () => {
  await loop.close();
  rmSync(fake.folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const submit = (overrides = {}) => loop.submit({ workerAdapterId: "claude-code", ...overrides });
/** Real time passes between the jobs, because a real process works. */
const drain = () => loop.drain(400, 150);
const until_paused = (run_id: string) =>
  vi.waitFor(async () => {
    const projection = await loop.run(run_id);
    expect(projection.run.phase).toBe("plan_limit");
    return projection;
  }, { timeout: 30_000, interval: 50 });
const usage = async (run_id: string) => (await loop.get(`/runs/${run_id}/usage`)).records as Array<Record<string, unknown>>;

it("completes a change, request_changes, fix and approval cycle on the plan alone", async () => {
  fake.next({ edits: { "add.js": `${RIGHT}// first\n` } }, { edits: { "add.js": RIGHT } });
  loop.verdicts.push(requestChanges("Remove the comment"), approve);
  const run_id = await submit({ instructions: "Use plain JavaScript", acceptance_commands: ["node test.js"] });
  await drain();
  const { run } = await loop.run(run_id);
  expect(run.state).toBe("completed");

  const [first, second] = fake.calls();
  expect(fake.calls()).toHaveLength(2);
  expect(first!.cwd).toContain(run_id);
  expect(first!.prompt).toContain("Make add() return the sum");
  expect(first!.prompt).toContain("Use plain JavaScript");
  expect(first!.prompt).toContain("node test.js");
  expect(flag(second, "--resume")).toBe(flag(first, "--session-id"));
  expect(second!.prompt).toContain("Remove the comment");
  expect(second!.prompt).toContain("add.js:1");

  const calls = (await usage(run_id)).filter(({ tool }) => tool === "worker");
  expect(calls).toHaveLength(2);
  expect(calls[0]).toMatchObject({ provider: "claude-code", source: "provider_reported", cost_usd: 0, output_tokens: 5 });
  expect(calls[0]!.notes).toContain("plan");
}, 60_000);

it("works when the daily limit leaves no money, because the plan costs none", async () => {
  vi.stubEnv("ACP_DAILY_LIMIT_USD", "0");
  vi.stubEnv("ACP_REVIEWER", "claude-code");
  fake.next({ edits: { "add.js": RIGHT } }, { result: { structured_output: approve } });
  const run_id = await submit();
  await drain();
  expect((await loop.run(run_id)).run.state).toBe("completed");
}, 60_000);

it("gives my answer to the same session", async () => {
  fake.next({ edits: { "add.js": RIGHT } }, {});
  loop.verdicts.push(escalate("Should empty input be an error?"), approve);
  const run_id = await submit();
  await drain();
  const { run } = await loop.run(run_id);
  expect(run.state).toBe("awaiting_human");
  await loop.post(`/human-requests/${run.waiting!.ref_id}/respond`, { action: "answer", answer_text: "Treat it as zero" });
  await drain();
  expect((await loop.run(run_id)).run.state).toBe("completed");
  expect(fake.calls()[1]!.prompt).toContain("Treat it as zero");
  expect(flag(fake.calls()[1], "--resume")).toBe(flag(fake.calls()[0], "--session-id"));
}, 60_000);

it("stops Claude when the run is cancelled", async () => {
  fake.next({ delay_ms: 60_000 });
  const run_id = await submit();
  const { task } = await loop.run(run_id);
  await loop.deliver("run-task", { runId: run_id, taskId: task!.id, task });
  await vi.waitFor(() => expect(fake.calls()).toHaveLength(1), 10_000);
  await loop.post(`/runs/${run_id}/cancel`, {});
  await drain();
  const projection = await loop.run(run_id);
  expect(projection.run.state).toBe("cancelled");
  expect(projection.cancellation).toMatchObject({ worker_stopped: true });
  expect(fake.finished()).toBe(0);
}, 60_000);

it("pauses at the plan limit, starts nothing else meanwhile, and goes on after the reset", async () => {
  fake.next(limit_reached(10_000), { edits: { "add.js": RIGHT } }, { edits: { "add.js": RIGHT } });
  loop.verdicts.push(approve, approve);
  const first = await submit();
  const working = drain();
  const { run: waiting, workerSummary } = await until_paused(first);
  expect(waiting.metadata.deadline_at).toBeUndefined();
  expect(workerSummary).toContain("limit");
  const second = await submit();
  await until_paused(second);
  expect(fake.calls()).toHaveLength(1);
  await working;
  await drain();
  for (const run_id of [first, second]) {
    const { run } = await loop.run(run_id);
    expect(run.state).toBe("completed");
    expect(run.phase).not.toBe("plan_limit");
  }
  expect(fake.calls()).toHaveLength(3);
}, 60_000);

it("lets a fresh, read-only Claude session review each version", async () => {
  vi.stubEnv("ACP_REVIEWER", "claude-code");
  vi.stubEnv("ACP_REVIEWER_MODEL", "some-model");
  fake.next(
    { edits: { "add.js": `${RIGHT}// first\n` } },
    { edits: { "add.js": WRONG }, result: { structured_output: requestChanges("Remove the comment") } },
    { edits: { "add.js": RIGHT } },
    { result: { structured_output: approve } }
  );
  const run_id = await submit();
  await drain();
  expect((await loop.run(run_id)).run.state).toBe("completed");
  const [worker, review, , second_review] = fake.calls();
  expect(fake.calls()).toHaveLength(4);
  expect(flag(review, "--tools")).toBe("Read,Glob,Grep");
  expect(flag(review, "--model")).toBe("some-model");
  expect(flag(review, "--json-schema")).toContain("verdict");
  expect(review!.args).not.toContain("--resume");
  expect(second_review!.args).not.toContain("--resume");
  // It reads a copy, so what it wrote above did not reach the run.
  expect(review!.cwd).not.toBe(worker!.cwd);
  expect(review!.prompt).toContain("skeptical code reviewer");
  const reviews = (await usage(run_id)).filter(({ tool }) => tool === "reviewer");
  expect(reviews[0]).toMatchObject({ provider: "claude-code", cost_usd: 0, output_tokens: 5, cached_tokens: 80 });
  expect(reviews[0]!.notes).toContain("plan");
}, 60_000);

it("repeats the review after the plan limit instead of asking me", async () => {
  vi.stubEnv("ACP_REVIEWER", "claude-code");
  fake.next({ edits: { "add.js": RIGHT } }, limit_reached(6_000), { result: { structured_output: approve } });
  const run_id = await submit();
  const working = drain();
  await until_paused(run_id);
  expect(fake.calls()).toHaveLength(2);
  await working;
  expect((await loop.run(run_id)).run.state).toBe("completed");
  expect(fake.calls()).toHaveLength(3);
}, 60_000);

it("asks me when no Claude command is set for the review", async () => {
  vi.stubEnv("ACP_REVIEWER", "claude-code");
  vi.stubEnv("ACP_CLAUDE_CODE_CLI_COMMAND", "");
  // Cursor's stub gives simulated evidence, so the missing setting shows in the configuration.
  const { resolveIntegrationConfiguration } = await import("../../packages/config-loader/src/index.ts");
  expect(resolveIntegrationConfiguration().reviewer).toMatchObject({ mode: "stub", missing: "ACP_CLAUDE_CODE_CLI_COMMAND" });
}, 60_000);
