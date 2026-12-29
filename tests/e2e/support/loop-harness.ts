import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { Task } from "../../../packages/contracts/src/index.ts";
import { AdapterRunRecordStore, type RunProjection } from "../../../packages/persistence/src/index.ts";
import { createApp } from "../../../apps/control-plane/src/app.ts";
import { createDependencyContainer, type DependencyContainer } from "../../../apps/control-plane/src/server/dependency-container.ts";
import { queueProcessors } from "../../../apps/worker/src/processors/index.ts";
import { resolveE2eRedisUrl } from "../../../scripts/e2e-stack.mjs";
import { resetWorker } from "./fake-worker.ts";

/**
 * The real HTTP app, queues, Redis, Git workspace, test command and reviewer client,
 * driven one job at a time. Only the two paid services are replaced: Cursor by
 * functions that edit files, Perplexity by a local server.
 */
// ioredis belongs to the worker, not to the repository root.
const { Redis } = createRequire(join(process.cwd(), "apps/worker/package.json"))("ioredis");
const silent: DependencyContainer["logger"] = { debug() {}, info() {}, warn() {}, error() {}, child: () => silent };

export const write = (text: string, file = "add.js") => (cwd: string) => writeFileSync(join(cwd, file), text);
export const WRONG = "module.exports = (a, b) => a - b;\n";
export const RIGHT = "module.exports = (a, b) => a + b;\n";

export const approve = { verdict: "approve", severity: "none", confidence: "high", summary: "Correct", findings: [] };
export const requestChanges = (summary = "Strings are concatenated") => ({
  verdict: "request_changes",
  severity: "high",
  confidence: "high",
  summary,
  findings: [{ classification: "blocker", summary, file: "add.js", line: 1, recommendation: "Convert to Number" }]
});
export const escalate = (summary: string) => ({
  verdict: "escalate",
  severity: "medium",
  confidence: "high",
  summary,
  findings: [{ classification: "question_for_human", summary, file: null, line: null, recommendation: null }]
});

/** A parsed response; the tests check its content. */
type Json = ReturnType<typeof JSON.parse>;

export interface Loop {
  root: string;
  redis: DependencyContainer["redis"];
  app: FastifyInstance;
  deps: DependencyContainer;
  verdicts: unknown[];
  prompts: string[];
  /** Runs before each answer of the replaced reviewer. */
  hooks: {
    before_review?: () => Promise<unknown> | void;
    /** HTTP status of the next answers; then 200 again. */
    review_errors?: number[];
  };
  submit(overrides?: Partial<Task>): Promise<string>;
  /** Processes one job of a queue, as BullMQ would deliver it. */
  deliver(queue: string, data: Record<string, unknown>, delivery?: { attemptsMade: number; attempts: number }): Promise<Json>;
  /** Processes every job until none is left, with retries as BullMQ does. Jobs for another day stay. `pause_ms`: time for a real worker process. */
  drain(max_jobs?: number, pause_ms?: number): Promise<number>;
  run(run_id: string): Promise<RunProjection>;
  post(url: string, payload?: object): Promise<{ status: number; body: Json }>;
  get(url: string): Promise<Json>;
  close(): Promise<void>;
}

export async function startLoop(env: Record<string, string> = {}): Promise<Loop> {
  resetWorker();
  const root = mkdtempSync(join(tmpdir(), "acp-loop-"));
  write("module.exports = () => 0;\n")(root);
  write('const add = require("./add.js"); if (add(2, 2) !== 4) { console.log("wrong sum"); process.exit(1); }\n', "test.js")(root);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "pipe" });
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", "first");

  const verdicts: unknown[] = [];
  const prompts: string[] = [];
  const hooks: Loop["hooks"] = {};
  const server: Server = createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", async () => {
      prompts.push(JSON.parse(raw).input);
      await hooks.before_review?.();
      const failure = hooks.review_errors?.shift();
      if (failure) {
        response.writeHead(failure).end("busy");
        return;
      }
      response.writeHead(200, { "content-type": "application/json" });
      const content = [{ type: "output_text", text: JSON.stringify(verdicts.shift()) }];
      const usage = { input_tokens: 90, output_tokens: 10, total_tokens: 100, cost: { total_cost: 0.01 } };
      response.end(JSON.stringify({ status: "completed", output: [{ type: "message", content }], usage }));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));

  const settings = {
    ACP_CURSOR_API_KEY: "not-a-real-key",
    ACP_CURSOR_RUNTIME: "local",
    ACP_CURSOR_WORKSPACE: root,
    ACP_TEST_COMMAND: "node test.js",
    ACP_PERPLEXITY_API_KEY: "not-a-real-key",
    ACP_PERPLEXITY_API_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    ACP_GITHUB_TOKEN: "",
    ACP_GITHUB_WEBHOOK_SECRET: "",
    ACP_REVIEWER: "",
    ACP_CLAUDE_CODE_CLI_COMMAND: "",
    ACP_GITHUB_WEBHOOK_ALLOW_UNSIGNED: "true",
    ACP_WORKER_CALL_ESTIMATE_USD: "0.5",
    ACP_REVIEW_CALL_ESTIMATE_USD: "0.05",
    ...env
  };
  for (const [name, value] of Object.entries(settings)) {
    vi.stubEnv(name, value);
  }

  const redis = new Redis(resolveE2eRedisUrl(), { maxRetriesPerRequest: null });
  await redis.flushdb();
  const deps = createDependencyContainer(redis);
  deps.logger = silent;
  const app = createApp(deps);
  await app.ready();
  const records = new AdapterRunRecordStore(redis);

  const deliver: Loop["deliver"] = async (queue, data, delivery) => {
    const entry = queueProcessors.find((candidate) => candidate.name === queue)!;
    const job = { id: `test-${randomUUID()}`, data, attemptsMade: delivery?.attemptsMade ?? 0, opts: { attempts: delivery?.attempts ?? 1 } };
    return entry.process(job as never, deps.runProjectionStore, records, redis, silent);
  };

  return {
    root,
    redis,
    app,
    deps,
    verdicts,
    prompts,
    hooks,
    deliver,
    async submit(overrides = {}) {
      const response = await app.inject({
        method: "POST",
        url: "/tasks",
        payload: {
          id: `task-${randomUUID()}`,
          objective: `Make add() return the sum (${randomUUID().slice(0, 8)})`,
          targetRepository: { owner: "acme", name: "demo" },
          workerAdapterId: "cursor-agent",
          policyProfile: "local-dev-policy",
          risk_tier: "low",
          ...overrides
        }
      });
      if (response.statusCode !== 201) {
        throw new Error(`submit: ${response.statusCode} ${response.body}`);
      }
      return response.json().runId as string;
    },
    async drain(max_jobs = 40, pause_ms = 0) {
      let handled = 0;
      for (;;) {
        let found = false;
        for (const entry of queueProcessors) {
          const jobs = await entry.queue(redis).getJobs(["waiting", "delayed", "prioritized"], 0, 20, true);
          const job = jobs.find(({ opts }) => (opts.delay ?? 0) < 600_000);
          if (!job) {
            continue;
          }
          found = true;
          await new Promise((done) => setTimeout(done, pause_ms));
          await job.remove();
          const attempts = Math.max(1, job.opts.attempts ?? 1);
          for (let attemptsMade = 0; attemptsMade < attempts; attemptsMade += 1) {
            try {
              await deliver(entry.name, job.data as never, { attemptsMade, attempts });
              break;
            } catch {
              // BullMQ would wait and deliver it again.
            }
          }
          if (++handled >= max_jobs) {
            throw new Error(`More than ${max_jobs} jobs ran; the loop does not end.`);
          }
        }
        if (!found) {
          return handled;
        }
      }
    },
    async run(run_id) {
      const projection = await deps.runProjectionStore.findByRunId(run_id);
      if (!projection) {
        throw new Error(`Run ${run_id} not found.`);
      }
      return projection;
    },
    async post(url, payload) {
      const response = await app.inject({ method: "POST", url, payload });
      return { status: response.statusCode, body: response.json() };
    },
    async get(url) {
      return (await app.inject({ method: "GET", url })).json();
    },
    async close() {
      await app.close();
      vi.unstubAllEnvs();
      redis.disconnect();
      server.closeAllConnections();
      server.close();
      for (const folder of [root, join(tmpdir(), ".acp-worktrees", basename(root))]) {
        rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      }
    }
  };
}
