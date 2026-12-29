import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { worker } from "./support/fake-worker.ts";
import { RIGHT, approve, startLoop, write, type Loop } from "./support/loop-harness.ts";
import { advance_queue } from "../../apps/control-plane/src/lib/task-queue.ts";
import { sweep_runs } from "../../apps/worker/src/maintenance.ts";
import { AdapterRunRecordStore } from "../../packages/persistence/src/index.ts";

vi.mock("../../apps/worker/src/adapters/resolve-adapter.ts", async () =>
  (await import("./support/fake-worker.ts")).fakeAdapterModule
);

/** Stands in for GitHub: real Git repositories in a folder and a small API server. */
let hub: string;
let api: Server;
let calls: Array<{ method: string; url: string; body?: Record<string, string> }>;
let pulls: Array<{ number: number; html_url: string; head: string }>;
let api_fails: number;
let loop: Loop;

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();

beforeEach(async () => {
  [calls, pulls, api_fails] = [[], [], 0];
  hub = mkdtempSync(join(tmpdir(), "acp-hub-"));
  api = createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", () => {
      const body = raw ? JSON.parse(raw) : undefined;
      calls.push({ method: request.method!, url: request.url!, body });
      const send = (status: number, value: unknown) =>
        response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
      if (request.url === "/repos/acme/demo") {
        send(200, { default_branch: "main" });
      } else if (request.method === "GET") {
        const head = new URL(request.url!, "http://x").searchParams.get("head");
        send(200, pulls.filter((pull) => `acme:${pull.head}` === head));
      } else if (api_fails-- > 0) {
        send(502, { message: "bad gateway" });
      } else {
        const pull = { number: pulls.length + 1, html_url: `https://github.com/acme/demo/pull/${pulls.length + 1}`, head: body!.head };
        pulls.push(pull);
        send(201, pull);
      }
    });
  });
  await new Promise<void>((done) => api.listen(0, "127.0.0.1", done));
  loop = await startLoop({
    ACP_TEST_COMMAND: "",
    ACP_GITHUB_TOKEN: "not-a-real-token",
    ACP_GITHUB_API_BASE_URL: `http://127.0.0.1:${(api.address() as AddressInfo).port}`,
    ACP_GITHUB_GIT_URL: hub
  });
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", join(hub, "acme", "demo.git")]);
  git(loop.root, "remote", "add", "origin", join(hub, "acme", "demo.git"));
  git(loop.root, "push", "-q", "origin", "main");
}, 30_000);

afterEach(async () => {
  await loop.close();
  api.closeAllConnections();
  api.close();
  rmSync(hub, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const sweep = () =>
  sweep_runs({
    store: loop.deps.runProjectionStore,
    records: new AdapterRunRecordStore(loop.redis),
    redis: loop.redis,
    logger: loop.deps.logger
  });
const add = async (more: object = {}, edit = write(`${RIGHT}// ${worker.submissions.length}\n`)) => {
  worker.edits.push(edit);
  loop.verdicts.push({ ...approve, summary: "Correct, says @someone with not-a-real-token" });
  const { body } = await loop.post("/queue", {
    objective: "Make add() return the sum", acceptance_commands: ["node test.js"], owner: "acme", repo: "demo", risk_tier: "low", ...more
  });
  await advance_queue(loop.deps);
  await loop.drain();
  await sweep();
  const entry = ((await loop.get("/queue")) as Array<{ id: string; run_id: string }>).find(({ id }) => id === body.id)!;
  return { id: body.id as string, projection: await loop.run(entry.run_id) };
};
const remote_branches = () => git(join(hub, "acme", "demo.git"), "branch", "--format=%(refname:short)").split("\n");

it("opens one pull request with the evidence, and never merges it", async () => {
  const { projection } = await add();
  expect(projection.delivery).toMatchObject({ status: "delivered", url: "https://github.com/acme/demo/pull/1" });
  await sweep();
  const created = calls.filter(({ method }) => method === "POST");
  expect(created).toHaveLength(1);
  const { base, head, title, body } = created[0]!.body!;
  expect(base).toBe("main");
  expect(remote_branches()).toContain(head);
  expect(title).toBe("Make add() return the sum");
  expect(body).toContain("`node test.js`");
  expect(body).toContain("passed");
  expect(body).toContain("Correct, says");
  expect(body).not.toContain("@someone");
  expect(body).not.toContain("not-a-real-token");
  expect(body).toContain("$0.51");
  expect(calls.some(({ url, method }) => url.includes("merge") || method === "PUT")).toBe(false);
  expect(JSON.stringify(await loop.get("/check-in"))).toContain("/pull/1");
}, 60_000);

it("tries again after a temporary error, without a second pull request", async () => {
  api_fails = 1;
  const { projection } = await add();
  expect(projection.delivery).toMatchObject({ status: "retrying", attempts: 1 });
  await loop.deps.runProjectionStore.update(projection.run.id, (current) => ({
    ...current,
    delivery: { ...current.delivery!, next_try_at: "2020-01-01T00:00:00.000Z" }
  }));
  await sweep();
  expect((await loop.run(projection.run.id)).delivery?.status).toBe("delivered");
  expect(pulls).toHaveLength(1);
}, 60_000);

it("stacks the pull request of a dependent task", async () => {
  const first = await add();
  const second = await add({ after: first.id });
  expect(second.projection.delivery?.status).toBe("delivered");
  expect(calls.filter(({ method }) => method === "POST")[1]!.body!.base).toBe(pulls[0]!.head);
}, 90_000);

it("publishes nothing from commits that are not on GitHub yet", async () => {
  write("private\n", "private.txt")(loop.root);
  git(loop.root, "add", "-A");
  git(loop.root, "-c", "user.name=T", "-c", "user.email=t@example.com", "commit", "-qm", "not pushed");
  const { projection } = await add();
  expect(projection.delivery).toMatchObject({ status: "failed" });
  expect(projection.delivery?.error).toContain("not on GitHub");
  expect(remote_branches()).toEqual(["main"]);
  const check_in = await loop.get("/check-in");
  expect(check_in.needs_me[0].problem).toContain("not on GitHub");

  git(loop.root, "push", "-q", "origin", "main");
  expect((await loop.post(`/runs/${projection.run.id}/deliver`)).status).toBe(200);
  await sweep();
  expect((await loop.run(projection.run.id)).delivery?.status).toBe("delivered");
}, 60_000);

it("does not bother the user when there is nothing to publish", async () => {
  const { projection } = await add({ acceptance_commands: ["node -e 0"] }, () => undefined);
  expect(projection.run.state).toBe("completed");
  expect(projection.delivery).toMatchObject({ status: "skipped", error: expect.stringContaining("changed nothing") });
  expect((await loop.get("/check-in")).needs_me).toEqual([]);
}, 60_000);

it("publishes nothing to a repository the workspace does not belong to", async () => {
  git(loop.root, "remote", "set-url", "origin", join(hub, "acme", "other.git"));
  const { projection } = await add();
  expect(projection.delivery?.error).toContain("acme/demo");
  expect(remote_branches()).toEqual(["main"]);
}, 60_000);
