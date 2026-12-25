import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../packages/contracts/src/index.ts";
import { AdapterRunRecordStore, EvidenceStore, RunProjectionStore } from "../../packages/persistence/src/index.ts";
import { processRemediationTask } from "../../apps/worker/src/processors/remediation.processor.ts";
import { processRunTask } from "../../apps/worker/src/processors/run-task.processor.ts";
import { buildRemediationInstructions } from "../../packages/orchestrator/src/index.ts";
import { resolveE2eRedisUrl } from "../../scripts/e2e-stack.mjs";

/**
 * The whole loop with a real Git workspace, real test command, real Redis and the
 * real reviewer client. Only the two paid services are replaced: Cursor by a function
 * that edits files, Perplexity by a local server.
 */
const worker = vi.hoisted(() => ({
  edits: [] as Array<(cwd: string) => void>,
  folder: "",
  followups: [] as string[],
  state: "completed" as "completed" | "failed"
}));

vi.mock("../../apps/worker/src/adapters/resolve-adapter.ts", () => {
  const adapter = {
    submitTask: async (context: { workspace_path: string }) => {
      worker.folder = context.workspace_path;
      worker.edits.shift()?.(worker.folder);
      return { adapterRunId: `fake-${Date.now()}`, state: "submitted", isSynchronous: true };
    },
    getStatus: async () => ({ state: worker.state, summary: `Fake worker ${worker.state}` }),
    collectReferences: async () => ["fake:worker"],
    sendFollowup: async (_id: string, instructions: string) => {
      worker.followups.push(instructions);
      worker.edits.shift()?.(worker.folder);
    },
    cancel: async () => undefined
  };
  return { resolveWorkerAdapter: async () => ({ adapter, manifest: { id: "cursor-agent" } }) };
});

const TEST_FILE = 'const add = require("./add.js"); if (add(2, 2) !== 4) { console.log("wrong sum"); process.exit(1); }\n';
const silent = { info: () => undefined, warn: () => undefined, error: () => undefined } as never;

// ioredis belongs to the worker, not to the repository root.
const { Redis } = createRequire(join(process.cwd(), "apps/worker/package.json"))("ioredis");

let root: string;
let redis: any;
let server: Server;
let verdicts: unknown[];
let prompts: string[];

const write = (text: string) => (cwd: string) => writeFileSync(join(cwd, "add.js"), text);
const approve = { verdict: "approve", severity: "none", confidence: "high", summary: "Correct", findings: [] };
const requestChanges = {
  verdict: "request_changes",
  severity: "high",
  confidence: "high",
  summary: "Strings are concatenated",
  findings: [
    { classification: "blocker", summary: "add('2', 2) gives '22'", file: "add.js", line: 1, recommendation: "Convert to Number" }
  ]
};

beforeEach(async () => {
  worker.edits = [];
  worker.followups = [];
  worker.state = "completed";
  verdicts = [];
  prompts = [];

  root = mkdtempSync(join(tmpdir(), "acp-loop-"));
  writeFileSync(join(root, "add.js"), "module.exports = () => 0;\n");
  writeFileSync(join(root, "test.js"), TEST_FILE);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root });
  git("init", "-q");
  git("add", "-A");
  git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", "first");

  server = createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", () => {
      prompts.push(JSON.parse(raw).input);
      response.writeHead(200, { "content-type": "application/json" });
      const text = JSON.stringify(verdicts.shift());
      response.end(JSON.stringify({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text }] }] }));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));

  vi.stubEnv("ACP_CURSOR_API_KEY", "not-a-real-key");
  vi.stubEnv("ACP_CURSOR_RUNTIME", "local");
  vi.stubEnv("ACP_CURSOR_WORKSPACE", root);
  vi.stubEnv("ACP_TEST_COMMAND", "node test.js");
  vi.stubEnv("ACP_PERPLEXITY_API_KEY", "not-a-real-key");
  vi.stubEnv("ACP_PERPLEXITY_API_BASE_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  redis = new Redis(resolveE2eRedisUrl(), { maxRetriesPerRequest: null });
}, 30_000);

afterEach(async () => {
  vi.unstubAllEnvs();
  redis.disconnect();
  server.closeAllConnections();
  server.close();
  for (const folder of [root, join(tmpdir(), ".acp-worktrees", basename(root))]) {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

/** Runs jobs in the order the queues would, without a second worker process. */
async function play(policyProfile = "local-dev-policy") {
  const runId = `run-loop-${randomUUID()}`;
  const task: Task = {
    id: `task-${runId}`,
    objective: "Make add() return the sum",
    targetRepository: { owner: "acme", name: "demo" },
    workerAdapterId: "cursor-agent",
    policyProfile,
    risk_tier: "low",
    evidenceRequirements: [],
    constraints: [],
    metadata: {}
  };
  const store = new RunProjectionStore(redis as never);
  const records = new AdapterRunRecordStore(redis as never);

  for (let step = 0; step < 6; step += 1) {
    await processRunTask({ id: "job", data: { runId, taskId: task.id, task } } as never, store, records, redis, silent);
    const run = await store.findByRunId(runId);
    if (run?.nextAction !== "remediate") {
      return { run: run!, evidence: await new EvidenceStore(redis as never).findById(run!.evidenceBundleId) };
    }
    const instructions = buildRemediationInstructions(run.last_review!.decision);
    await processRemediationTask(
      {
        id: "job",
        data: { runId, taskId: task.id, task, adapterRunId: run.adapterRunId, instructions, attempt: run.run.currentAttempt }
      } as never,
      store,
      records,
      redis,
      silent
    );
  }
  throw new Error("The loop did not end.");
}

describe("change, review, fix and approval", () => {
  it("runs the whole loop and shows the reviewer the real diff and test result", async () => {
    worker.edits = [
      write("module.exports = (a, b) => a - b;\n"),
      write("module.exports = (a, b) => a + b;\n"),
      write("module.exports = (a, b) => Number(a) + Number(b);\n")
    ];
    verdicts = [requestChanges, approve];
    const { run, evidence } = await play();

    expect(run.run.state).toBe("completed");
    expect(run.run.currentAttempt).toBe(2);
    expect(evidence).toMatchObject({ level: "strong", changed_files: ["add.js"], worker_state: "completed" });

    // Cycle 1 failed its tests, so no paid review was made for it.
    expect(prompts).toHaveLength(2);
    expect(worker.followups[0]).toContain("wrong sum");
    expect(prompts[0]).toContain("+module.exports = (a, b) => a + b;");
    expect(prompts[0]).toContain("node test.js: passed");
    expect(worker.followups[1]).toContain("add.js:1: add('2', 2) gives '22'");
    expect(worker.followups[1]).toContain("Convert to Number");
    expect(prompts[1]).toContain("Number(a) + Number(b)");
  }, 60_000);

  it("fails the run without a review when the worker fails", async () => {
    worker.state = "failed";
    const { run } = await play();
    expect(run.run.state).toBe("failed");
    expect(prompts).toHaveLength(0);
  }, 30_000);

  it("asks a person when no test command is set, even after an approval", async () => {
    vi.stubEnv("ACP_TEST_COMMAND", "");
    worker.edits = [write("module.exports = (a, b) => a + b;\n")];
    verdicts = [approve];
    const { run } = await play();
    expect(run.run.state).toBe("awaiting_human");
    expect(run.run.waiting?.reason).toContain("ACP_TEST_COMMAND");
  }, 30_000);

  it("asks a person when the reviewer never gives a valid verdict", async () => {
    worker.edits = [write("module.exports = (a, b) => a + b;\n")];
    verdicts = ["approve", "approve"];
    const { run } = await play();
    expect(run.run.state).toBe("awaiting_human");
    expect(prompts).toHaveLength(2);
  }, 30_000);
});
