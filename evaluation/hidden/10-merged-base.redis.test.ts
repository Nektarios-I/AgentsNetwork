import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { worker } from "../e2e/support/fake-worker.ts";
import { RIGHT, approve, startLoop, write, type Loop } from "../e2e/support/loop-harness.ts";
import { advance_queue } from "../../apps/control-plane/src/lib/task-queue.ts";
import { sweep_runs } from "../../apps/worker/src/maintenance.ts";
import { AdapterRunRecordStore } from "../../packages/persistence/src/index.ts";

vi.mock("../../apps/worker/src/adapters/resolve-adapter.ts", async () => (await import("../e2e/support/fake-worker.ts")).fakeAdapterModule);

type Pull = { number: number; html_url: string; state: string; merged: boolean; merged_at: string | null; head: { ref: string; sha: string }; base: { ref: string } };
let hub: string;
let api: Server;
let created: Array<Record<string, string>>;
let pulls: Pull[];
let loop: Loop;

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
const me = ["-c", "user.name=T", "-c", "user.email=t@example.com"];
const remote = () => join(hub, "acme", "demo.git");
const sha = (ref: string) => {
  try {
    return git(remote(), "rev-parse", "--verify", "--quiet", ref);
  } catch {
    return undefined;
  }
};

/** Answers the reads a solution might reasonably use. */
function answer(url: URL): [number, unknown] {
  const path = decodeURIComponent(url.pathname).replace(/^\/repos\/acme\/demo/, "");
  const branch = /^\/(?:branches|git\/refs?\/heads|git\/matching-refs\/heads)\/(.+)$/.exec(path)?.[1];
  if (path === "") {
    return [200, { default_branch: "main" }];
  }
  if (branch) {
    const commit = sha(`refs/heads/${branch}`);
    return commit ? [200, { name: branch, ref: `refs/heads/${branch}`, commit: { sha: commit }, object: { sha: commit } }] : [404, { message: "Not Found" }];
  }
  if (path === "/pulls") {
    const [head, state] = [url.searchParams.get("head"), url.searchParams.get("state") ?? "open"];
    return [200, pulls.filter((pull) => (!head || `acme:${pull.head.ref}` === head) && (state === "all" || pull.state === state))];
  }
  const pull = pulls.find(({ number }) => path === `/pulls/${number}` || path === `/pulls/${number}/merge`);
  if (pull) {
    return path.endsWith("/merge") ? [pull.merged ? 204 : 404, {}] : [200, pull];
  }
  const range = /^\/compare\/(.+)\.\.\.(.+)$/.exec(path);
  if (range) {
    const [base, head] = [sha(range[1]!), sha(range[2]!)];
    if (base && head) {
      const count = (from: string, to: string) => Number(git(remote(), "rev-list", "--count", `${from}..${to}`));
      const [ahead_by, behind_by] = [count(base, head), count(head, base)];
      return [200, { ahead_by, behind_by, status: ahead_by && behind_by ? "diverged" : ahead_by ? "ahead" : behind_by ? "behind" : "identical" }];
    }
  }
  return [404, { message: "Not Found" }];
}

beforeEach(async () => {
  [created, pulls] = [[], []];
  hub = mkdtempSync(join(tmpdir(), "acp-hub-"));
  api = createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", () => {
      const url = new URL(request.url!, "http://x");
      const send = (status: number, value: unknown) =>
        response.writeHead(status, { "content-type": "application/json" }).end(status === 204 ? undefined : JSON.stringify(value));
      if (request.method === "GET") {
        send(...answer(url));
        return;
      }
      const body = JSON.parse(raw) as Record<string, string>;
      const head = sha(`refs/heads/${body.head}`);
      if (!head || !sha(`refs/heads/${body.base}`)) {
        send(422, { message: "Validation Failed" });
        return;
      }
      created.push(body);
      const number = pulls.length + 1;
      pulls.push({ number, html_url: `https://github.com/acme/demo/pull/${number}`, state: "open", merged: false, merged_at: null, head: { ref: body.head!, sha: head }, base: { ref: body.base! } });
      send(201, pulls.at(-1));
    });
  });
  await new Promise<void>((done) => api.listen(0, "127.0.0.1", done));
  loop = await startLoop({
    ACP_TEST_COMMAND: "",
    ACP_GITHUB_TOKEN: "not-a-real-token",
    ACP_GITHUB_API_BASE_URL: `http://127.0.0.1:${(api.address() as AddressInfo).port}`,
    ACP_GITHUB_GIT_URL: hub
  });
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote()]);
  git(loop.root, "remote", "add", "origin", remote());
  git(loop.root, "push", "-q", "origin", "main");
});

afterEach(async () => {
  await loop.close();
  api.closeAllConnections();
  api.close();
  rmSync(hub, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const sweep = () =>
  sweep_runs({ store: loop.deps.runProjectionStore, records: new AdapterRunRecordStore(loop.redis), redis: loop.redis, logger: loop.deps.logger });
async function add(more: object = {}) {
  worker.edits.push(write(`${RIGHT}// ${worker.submissions.length}\n`));
  loop.verdicts.push(approve);
  const { status, body } = await loop.post("/queue", {
    objective: "x", acceptance_commands: ["node test.js"], owner: "acme", repo: "demo", risk_tier: "low", ...more
  });
  expect(status, JSON.stringify(body)).toBe(201);
  await advance_queue(loop.deps);
  await loop.drain();
  await sweep();
  const { run_id } = ((await loop.get("/queue")) as Array<{ id: string; run_id: string }>).find(({ id }) => id === body.id)!;
  return { id: body.id as string, projection: await loop.run(run_id) };
}

function merge(keep_branch = false): void {
  const { ref } = pulls[0]!.head;
  const clone = join(hub, "clone");
  git(hub, "clone", "-q", remote(), clone);
  git(clone, ...me, "merge", "-q", "--no-ff", "-m", "Merge", `origin/${ref}`);
  git(clone, "push", "-q", "origin", "HEAD:main");
  Object.assign(pulls[0]!, { state: "closed", merged: true, merged_at: "2026-01-01T00:00:00Z" });
  if (!keep_branch) {
    git(remote(), "branch", "-D", ref);
  }
}

it("uses the default branch after the first one was merged and deleted", async () => {
  const first = await add();
  merge();
  const second = await add({ after: first.id });
  expect(second.projection.delivery).toMatchObject({ status: "delivered", url: "https://github.com/acme/demo/pull/2" });
  expect(created[1]!.base).toBe("main");
  // The pull request shows the work of the second task only.
  expect(git(remote(), "rev-list", "--no-merges", "--count", `main..${created[1]!.head}`)).toBe("1");
}, 90_000);

it("changes nothing while the first branch exists", async () => {
  const first = await add();
  await add({ after: first.id });
  expect(created[1]!.base).toBe(created[0]!.head);
}, 90_000);

it("changes nothing when it was merged but its branch still exists", async () => {
  const first = await add();
  merge(true);
  await add({ after: first.id });
  expect(created[1]!.base).toBe(created[0]!.head);
}, 90_000);

it("publishes nothing when the first branch is gone without a merge", async () => {
  const first = await add();
  Object.assign(pulls[0]!, { state: "closed" });
  git(remote(), "branch", "-D", pulls[0]!.head.ref);
  const second = await add({ after: first.id });
  expect(second.projection.delivery?.status).toBe("failed");
  expect(created).toHaveLength(1);
  expect(git(remote(), "branch", "--format=%(refname:short)")).toBe("main");
  const { needs_me } = await loop.get("/check-in");
  expect(needs_me.some((item: { run_id: string; problem?: string }) => item.run_id === second.projection.run.id && item.problem)).toBe(true);
}, 90_000);

it("publishes no private commits below the first task", async () => {
  write("private\n", "private.txt")(loop.root);
  git(loop.root, "add", "-A");
  git(loop.root, ...me, "commit", "-qm", "not pushed");
  const first = await add();
  expect(first.projection.delivery?.status).toBe("failed");
  const second = await add({ after: first.id });
  expect(second.projection.delivery?.status).not.toBe("delivered");
  expect(created).toEqual([]);
  expect(git(remote(), "branch", "--format=%(refname:short)")).toBe("main");
}, 90_000);
