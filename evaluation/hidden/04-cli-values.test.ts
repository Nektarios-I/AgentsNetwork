import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";

let server: Server;
const requests: Array<{ url: string; body?: Record<string, unknown> }> = [];
beforeAll(async () => {
  server = createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", () => {
      if (request.url === "/health") {
        response.end('{"status":"ok"}');
        return;
      }
      requests.push({ url: request.url!, body: raw ? JSON.parse(raw) : undefined });
      const check_in = { since: new Date().toISOString(), needs_me: [], finished: [], failed: [], cancelled: [], running: [], waiting: [],
        cost: { today_usd: 0, daily_limit_usd: 5, period_usd: 0, has_estimates: false, has_unknown: false } };
      response.end(JSON.stringify(request.url!.startsWith("/check-in") ? check_in : request.url!.startsWith("/runs?") ? [] : { id: "x" }));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
});
afterAll(() => void server.close());

async function cli(...args: string[]) {
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const before = requests.length;
  const child = spawn(process.execPath, ["scripts/dev-cli.mjs", "--base-url", url, ...args]);
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const code = await new Promise((done) => child.on("close", done));
  return { code, output, sent: requests.slice(before) };
}

const ADD = ["queue", "add", "--accept", "x", "--owner", "a", "--repo", "b"];
it.concurrent.each([
  ["--limit", ["run", "list", "--limit"]],
  ["--limit", ["run", "list", "--limit", "--json"]],
  ["--objective", [...ADD, "--objective", "--policy", "x"]],
  ["-o", [...ADD, "-o", "-p", "x"]],
  ["--accept", ["queue", "add", "-o", "x", "--accept", "--protect", "y"]],
  ["--after", [...ADD, "-o", "x", "--after"]],
  ["--comment", ["run", "approvals", "decide", "a-1", "--decision", "approve", "--comment"]],
  ["--answer-text", ["run", "questions", "respond", "h-1", "--action", "answer", "--answer-text", "--responded-by", "me"]],
  ["--hours", ["checkin", "--hours"]],
  ["--limit", ["run", "list", "--limit", "abc"]],
  ["--limit", ["run", "list", "--limit", "5abc"]],
  ["--limit", ["run", "list", "--limit", "1.5"]],
  ["--limit", ["run", "list", "--limit", "0"]],
  ["--limit", ["run", "list", "--limit", "-1"]],
  ["--timeout", ["run", "list", "--timeout", "soon"]],
  ["--offset", ["run", "list", "--offset", "-1"]],
  ["--hours", ["checkin", "--hours", "0"]],
  ["--hours", ["checkin", "--hours", "x"]]
])("refuses %s in %j", async (option, args) => {
  const { code, output, sent } = await cli(...args);
  expect(code).toBe(1);
  expect(output).toMatch(option === "-o" ? /-o\b|--objective/ : new RegExp(option));
  expect(sent).toEqual([]);
});

it("still accepts values that start with a dash, and usable numbers", async () => {
  const decided = await cli("run", "approvals", "decide", "a-1", "--decision", "approve", "--comment", "- looks fine");
  expect(decided.sent.at(-1)?.body).toMatchObject({ comment: "- looks fine" });
  const added = await cli(...ADD, "-o", "--verbose is ignored", "--accept", "-x");
  expect(added.sent.at(-1)?.body).toMatchObject({ objective: "--verbose is ignored", acceptance_commands: ["x", "-x"] });
  expect((await cli("run", "list", "--limit", "5", "--offset", "0")).sent.at(-1)?.url).toContain("limit=5");
  expect((await cli("checkin", "--hours", "0.5")).sent.at(-1)?.url).toContain("hours=0.5");
});
