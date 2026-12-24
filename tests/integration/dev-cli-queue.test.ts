import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30_000 });

let server: Server;
let requests: Array<{ method: string; url: string; body: unknown }>;
const item = { objective: "Add a total", state: "completed", summary: "Correct", updated_at: "2026-01-01T00:00:00.000Z" };
const check_in = {
  since: "2026-01-01T00:00:00.000Z",
  needs_me: [
    {
      ...item,
      run_id: "run-2",
      question: { kind: "human", id: "human-2", text: "Which format?", options: [{ id: "cancel", label: "Cancel the run" }] }
    },
    { ...item, run_id: "run-3", problem: "No pull request was opened: not on GitHub", delivery: { status: "failed", attempts: 1 } }
  ],
  finished: [{ ...item, run_id: "run-1", cost_usd: 0.51, delivery: { status: "delivered", attempts: 1, url: "https://github.com/a/b/pull/1" } }],
  failed: [{ ...item, summary: "The \u001b[31mworker failed" }],
  running: [],
  waiting: [item],
  cost: { today_usd: 1.5, daily_limit_usd: 5, period_usd: 1.2, has_estimates: true, has_unknown: false }
};

beforeAll(async () => {
  server = createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", () => {
      requests.push({ method: request.method!, url: request.url!, body: raw ? JSON.parse(raw) : undefined });
      response.end(JSON.stringify(request.url!.startsWith("/check-in") ? check_in : { id: "queue-1" }));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
});
afterAll(() => void server.close());
beforeEach(() => {
  requests = [];
});

const cli = (...args: string[]) =>
  new Promise<{ code: number | null; out: string; err: string }>((done) => {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const child = spawn(process.execPath, ["scripts/dev-cli.mjs", ...args, "--base-url", url]);
    let [out, err] = ["", ""];
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", (code) => done({ code, out, err }));
  });

it("adds a task with its commands", async () => {
  const { code } = await cli(
    "queue", "add", "-o", "Add a total", "--accept", "npm test", "--accept", "npm run lint", "--protect", "tests",
    "--after", "queue-0", "--owner", "a", "--repo", "b", "--risk-tier", "low"
  );
  expect(code).toBe(0);
  expect(requests).toEqual([
    {
      method: "POST",
      url: "/queue",
      body: {
        objective: "Add a total", acceptance_commands: ["npm test", "npm run lint"], protected_paths: ["tests"],
        after: "queue-0", owner: "a", repo: "b", adapter: "cursor-agent", policy: "local-dev-policy", risk_tier: "low"
      }
    }
  ]);
});

it("does not add a task without a command that decides", async () => {
  const { code, err } = await cli("queue", "add", "-o", "Add a total");
  expect(code).toBe(1);
  expect(err).toContain("--accept");
  expect(requests).toEqual([]);
});

it("lists, removes and delivers again", async () => {
  await cli("queue", "list");
  await cli("queue", "remove", "queue-1");
  await cli("queue", "deliver", "run-3");
  expect(requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
    "GET /queue", "DELETE /queue/queue-1", "POST /runs/run-3/deliver"
  ]);
});

it("prints the check-in with the command that answers each question", async () => {
  const { out } = await cli("checkin", "--hours", "12");
  expect(requests[0]!.url).toBe("/check-in?hours=12");
  expect(out).toContain("NEEDS YOU (2)");
  expect(out).toContain("Which format?");
  expect(out).toContain("run questions respond human-2 --action answer --answer-text");
  expect(out).toContain("cancel: Cancel the run");
  expect(out).toContain("queue deliver run-3");
  expect(out).toContain("https://github.com/a/b/pull/1");
  expect(out).toContain("$1.50 of $5.00 today");
  expect(out).toContain("estimate");
  expect(out).not.toContain("\u001b");
  expect(JSON.parse((await cli("checkin", "--json")).out)).toEqual(check_in);
});
