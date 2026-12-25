import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ExecutionContext } from "@acp/contracts";
import { ClaudeCodeAdapter, type ClaudeRunRecord } from "../claude-code.adapter.ts";
import { usage_since } from "../claude-output-parser.ts";
import { ask_fresh_session, ClaudeLimitError } from "../fresh-session.ts";
import { create_fake_claude, flag, limit_reached } from "./fake-claude.ts";

let fake: ReturnType<typeof create_fake_claude>;
let workspace: string;
let artifacts: string;
const saved = new Map<string, ClaudeRunRecord>();
const recordStore = {
  get: async (id: string) => structuredClone(saved.get(id)),
  save: async (record: ClaudeRunRecord) => void saved.set(record.adapterRunId, structuredClone(record))
};

beforeEach(() => {
  saved.clear();
  fake = create_fake_claude();
  workspace = mkdtempSync(join(tmpdir(), "claude-work-"));
  artifacts = mkdtempSync(join(tmpdir(), "claude-artifacts-"));
  vi.stubEnv("FAKE_CLAUDE_DIR", fake.folder);
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const folder of [fake.folder, workspace, artifacts]) {
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

/** Each call gives a new object, as after a restart of ACP. */
const adapter = (options: Partial<ConstructorParameters<typeof ClaudeCodeAdapter>[0]> = {}) =>
  new ClaudeCodeAdapter({ mode: "live", command: fake.command, artifactRoot: artifacts, recordStore, ...options });
const context = (): ExecutionContext => ({
  taskId: "task-1",
  runId: "run-1",
  adapterId: "claude-code",
  repository: { owner: "acme", name: "demo" },
  workingDirectory: "/workspace",
  workspace_path: workspace,
  environment: { objective: "Add a & b \"quoted\"\nsecond line", instructions: "Keep it small" },
  evidenceRequirements: []
});
const until = async <T>(read: () => Promise<T> | T, done: (value: T) => boolean): Promise<T> => {
  for (let tries = 0; ; tries += 1) {
    const value = await read();
    if (done(value) || tries > 150) {
      return value;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
};
const ended = (id: string, options = {}) =>
  until(() => adapter(options).getStatus(id), ({ state }) => state !== "running");

it("runs in the run's folder with file tools only, and gives the whole task on stdin", async () => {
  const { adapterRunId } = await adapter({ model: "some-model" }).submitTask(context());
  expect(await ended(adapterRunId)).toMatchObject({ state: "completed", summary: "Done." });
  const [call] = fake.calls();
  expect(call!.cwd.toLowerCase()).toBe(workspace.toLowerCase());
  expect(call!.prompt).toContain('Add a & b "quoted"\nsecond line');
  expect(call!.prompt).toContain("Keep it small");
  // --restricted does not load the project's own instructions.
  expect(call!.prompt).toContain("AGENTS.md");
  expect(call!.args.join(" ")).not.toContain("quoted");
  expect(flag(call, "--permission-mode")).toBe("dontAsk");
  expect(flag(call, "--tools")).toBe("Read,Glob,Grep,Edit,Write");
  expect(flag(call, "--model")).toBe("some-model");
  expect(call!.args).toEqual(expect.arrayContaining(["--restricted", "--strict-mcp-config"]));
  expect(call!.args.join(" ")).not.toMatch(/dangerously|bypass|--bare|Bash/);
}, 30_000);

it("gives Claude no key and no setting that could bill something else than the plan", async () => {
  const names = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_SIMPLE", "ACP_GITHUB_TOKEN", "MY_SECRET"];
  names.forEach((name) => vi.stubEnv(name, "value-of-a-test"));
  vi.stubEnv("CLAUDE_CONFIG_DIR", "kept");
  const { adapterRunId } = await adapter().submitTask(context());
  await ended(adapterRunId);
  const { env } = fake.calls()[0]!;
  expect(names.filter((name) => name in env)).toEqual([]);
  expect(env).toMatchObject({ CLAUDE_CONFIG_DIR: "kept", CLAUDE_CODE_DISABLE_FAST_MODE: "1", CLAUDE_CODE_DISABLE_1M_CONTEXT: "1" });
}, 30_000);

it.each([
  ["signed out", { loggedIn: false, authMethod: "none" }],
  ["signed in with an API key", { loggedIn: true, authMethod: "api_key" }]
])("sends nothing when Claude Code is %s", async (_name, status) => {
  fake.sign_in(status);
  await expect(adapter().submitTask(context())).rejects.toThrow(/claude\.ai/);
  expect(fake.calls()).toHaveLength(0);
}, 30_000);

it("stops a session that uses an API key after all", async () => {
  fake.next({ api_key_source: "/login managed key", delay_ms: 60_000 });
  const { adapterRunId } = await adapter().submitTask(context());
  expect(await ended(adapterRunId)).toMatchObject({ state: "failed", summary: expect.stringContaining("API key") });
  expect(fake.finished()).toBe(0);
}, 30_000);

it("continues the same session for a fix, and counts each call's usage once", async () => {
  const usage = (cost: number, output: number) => ({
    total_cost_usd: cost,
    modelUsage: { "claude-test-1": { inputTokens: 100, outputTokens: output, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 } }
  });
  fake.next({ result: usage(0.25, 10) }, { result: usage(0.4, 30) });
  const { adapterRunId } = await adapter().submitTask(context());
  expect((await ended(adapterRunId)).usage).toMatchObject({ input_tokens: 100, output_tokens: 10, cost_usd: 0, model: "claude-test-1" });
  await adapter().sendFollowup(adapterRunId, "Fix the sign\nin add.js");
  const status = await ended(adapterRunId);
  // A resumed session reports its whole total.
  expect(status.usage).toMatchObject({ input_tokens: 0, output_tokens: 20, cost_usd: 0, notes: expect.stringContaining("$0.15") });
  const [first, second] = fake.calls();
  expect(flag(first, "--session-id")).toMatch(/^[0-9a-f-]{36}$/);
  expect(flag(second, "--resume")).toBe(flag(first, "--session-id"));
  expect(second!.prompt).toContain("Fix the sign\nin add.js");
}, 30_000);

it("pauses at the plan limit and continues the session after the reset", async () => {
  const resets_at = Date.now() + 4_000;
  fake.next(limit_reached(4_000), {});
  const { adapterRunId } = await adapter().submitTask(context());
  const status = await until(() => adapter().getStatus(adapterRunId), ({ paused }) => Boolean(paused));
  expect(status).toMatchObject({ state: "running", paused: { reason: expect.stringContaining("limit") } });
  expect(Date.parse(status.paused!.until)).toBeGreaterThanOrEqual(resets_at);
  expect(fake.calls()).toHaveLength(1);
  expect(await until(() => adapter().getStatus(adapterRunId), ({ state }) => state === "completed")).toMatchObject({ state: "completed" });
  expect(flag(fake.calls()[1], "--resume")).toBe(flag(fake.calls()[0], "--session-id"));
}, 30_000);

it.each([
  ["is being used", { isUsingOverage: true }],
  ["would be used next", { status: "allowed_warning", overageEnabled: true }],
  // As a real session reports it (2.1.302).
  ["would be used next, by its status", { status: "allowed_warning", overageStatus: "allowed", isUsingOverage: false }]
])("stops before more is billed when extra usage %s", async (_name, info) => {
  const resetsAt = Math.ceil(Date.now() / 1000) + 3_600;
  fake.next({ messages: [{ type: "rate_limit_event", rate_limit_info: { status: "allowed", resetsAt, ...info } }], delay_ms: 60_000 });
  const { adapterRunId } = await adapter().submitTask(context());
  const status = await until(() => adapter().getStatus(adapterRunId), ({ paused }) => Boolean(paused));
  expect(status.paused).toMatchObject({ until: new Date(resetsAt * 1000).toISOString(), reason: expect.stringContaining("usage credits") });
  expect(fake.finished()).toBe(0);
}, 30_000);

it("cancels work that an earlier ACP process started", async () => {
  fake.next({ delay_ms: 60_000 });
  const { adapterRunId } = await adapter().submitTask(context());
  await until(() => fake.calls().length, (count) => count === 1);
  expect(await adapter().cancel(adapterRunId)).toMatchObject({ stopped: true });
  expect(await adapter().getStatus(adapterRunId)).toMatchObject({ state: "cancelled" });
  expect(fake.finished()).toBe(0);
}, 30_000);

it("does not wake up a cancelled run after a plan limit", async () => {
  fake.next(limit_reached(1_000));
  const { adapterRunId } = await adapter().submitTask(context());
  await until(() => adapter().getStatus(adapterRunId), ({ paused }) => Boolean(paused));
  expect(await adapter().cancel(adapterRunId)).toMatchObject({ stopped: true });
  await new Promise((done) => setTimeout(done, 2_000));
  expect(await adapter().getStatus(adapterRunId)).toMatchObject({ state: "cancelled" });
  expect(fake.calls()).toHaveLength(1);
}, 30_000);

it("stops at the time limit", async () => {
  fake.next({ delay_ms: 60_000 });
  const { adapterRunId } = await adapter({ timeLimitMs: 1_500 }).submitTask(context());
  expect(await ended(adapterRunId)).toMatchObject({ state: "failed", summary: expect.stringContaining("time limit") });
  expect(fake.finished()).toBe(0);
}, 30_000);

it("continues the session when the computer stopped in between, but not for ever", async () => {
  fake.next({}, {}, {}, {});
  const { adapterRunId } = await adapter().submitTask(context());
  await ended(adapterRunId);
  // As if the machine had gone down: no result, and nobody reports any more.
  const lose = (): void => {
    const folder = join(artifacts, adapterRunId, readdirSync(join(artifacts, adapterRunId)).sort().at(-1)!);
    rmSync(join(folder, "exit.json"));
    rmSync(join(folder, "alive"), { force: true });
    const record = saved.get(adapterRunId)!;
    saved.set(adapterRunId, { ...record, state: "running", launched_at: new Date(0).toISOString() });
  };
  for (const calls of [2, 3]) {
    lose();
    expect(await adapter().getStatus(adapterRunId)).toMatchObject({ state: "running" });
    expect(await ended(adapterRunId)).toMatchObject({ state: "completed" });
    expect(fake.calls()).toHaveLength(calls);
    expect(flag(fake.calls().at(-1), "--resume")).toBe(flag(fake.calls()[0], "--session-id"));
  }
  lose();
  expect(await adapter().getStatus(adapterRunId)).toMatchObject({ state: "failed" });
  expect(fake.calls()).toHaveLength(3);
}, 30_000);

it.each([
  ["reports an error", { result: { is_error: true, result: "API Error: 500 overloaded" } }, "500 overloaded"],
  ["runs out of turns", { result: { subtype: "error_max_turns", is_error: true, result: "", errors: ["Too many turns"] } }, "Too many turns"],
  ["ends without a result", { result: null, exit_code: 1, messages: ["not json"] }, "without a result"]
])("fails when Claude %s", async (_name, step, text) => {
  fake.next(step);
  const { adapterRunId } = await adapter().submitTask(context());
  expect(await ended(adapterRunId)).toMatchObject({ state: "failed", summary: expect.stringContaining(text) });
}, 30_000);

it("says what is wrong when the command cannot be started", async () => {
  await expect(adapter({ command: join(workspace, "no-such-claude") }).submitTask(context())).rejects.toThrow(/ACP_CLAUDE_CODE_CLI_COMMAND/);
}, 30_000);

it("asks a fresh session that can only read and remembers nothing", async () => {
  fake.next({ result: { result: "text", structured_output: { verdict: "approve" } } });
  const answer = await ask_fresh_session({ command: fake.command, cwd: workspace, prompt: "Review", schema: { type: "object" }, timeout_ms: 20_000 });
  expect(JSON.parse(answer.text)).toEqual({ verdict: "approve" });
  expect(answer.usage).toMatchObject({ output_tokens: 5, cost_usd: 0 });
  const [call] = fake.calls();
  expect(flag(call, "--tools")).toBe("Read,Glob,Grep");
  expect(flag(call, "--json-schema")).toBe('{"type":"object"}');
  expect(call!.args).toEqual(expect.arrayContaining(["--restricted", "--no-session-persistence"]));
  expect(call!.args.join(" ")).not.toMatch(/--resume|--session-id|Edit|Write|Bash/);
  // The worker could have written instructions for its reviewer into CLAUDE.md.
  expect(call!.env.CLAUDE_CODE_DISABLE_CLAUDE_MDS).toBe("1");
}, 30_000);

it("tells a reached limit apart from a failed review, and stops at the time limit", async () => {
  const ask = (timeout_ms: number) => ask_fresh_session({ command: fake.command, cwd: workspace, prompt: "Review", timeout_ms });
  const resets_at = Date.now() + 60_000;
  fake.next(limit_reached(60_000), { delay_ms: 60_000 });
  const error = await ask(20_000).catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(ClaudeLimitError);
  expect(Date.parse((error as ClaudeLimitError).until)).toBeGreaterThanOrEqual(resets_at);
  await expect(ask(1_500)).rejects.toThrow(/time limit/);
  expect(fake.finished()).toBe(1);
}, 30_000);

it("does not call a small amount nothing", () => {
  const totals = { input_tokens: 1, output_tokens: 1, cached_tokens: 0, api_price_usd: 0.0033 };
  expect(usage_since(totals)!.notes).toContain("less than $0.01");
});
