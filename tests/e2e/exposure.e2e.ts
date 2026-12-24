import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { worker } from "./support/fake-worker.ts";
import { RIGHT, approve, startLoop, write, type Loop } from "./support/loop-harness.ts";

vi.mock("../../apps/worker/src/adapters/resolve-adapter.ts", async () =>
  (await import("./support/fake-worker.ts")).fakeAdapterModule
);

const SECRET = "made-up-secret";
let loop: Loop;
beforeEach(async () => {
  loop = await startLoop({ ACP_GITHUB_WEBHOOK_SECRET: SECRET, ACP_CURSOR_WEBHOOK_SECRET: SECRET });
}, 30_000);
afterEach(() => loop.close());

const sign = (body: string) => `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;
const deliver = (url: string, body: string, signature = sign(body), headers = {}) =>
  loop.app.inject({
    method: "POST",
    url,
    payload: body,
    headers: {
      "content-type": "application/json",
      "x-hub-signature-256": signature,
      "x-cursor-signature-256": signature,
      "x-github-event": "ping",
      "x-github-delivery": `delivery-${Math.random()}`,
      ...headers
    }
  });

describe("webhook signatures (H13)", () => {
  // Parsing and writing this again changes the spaces, the escape and the number.
  const body = '{ "zen": "caf\\u00e9",  "size": 1.0, "runId": "run-x", "status": "running" }';

  it.each(["/webhooks/github", "/webhooks/cursor"])("%s checks the bytes that were sent", async (url) => {
    expect((await deliver(url, body)).statusCode).toBe(200);
    expect((await deliver(url, body, sign(JSON.stringify(JSON.parse(body))))).statusCode).toBe(401);
    expect((await deliver(url, body.replace("run-x", "run-y"), sign(body))).statusCode).toBe(401);
  });

  it("answers 400 to a body that is not JSON", async () => {
    expect((await deliver("/webhooks/github", "{ no")).statusCode).toBe(400);
  });
});

describe("requests from other websites (H13)", () => {
  it.each([
    ["GET", "/runs"],
    ["GET", "/check-in"],
    ["POST", "/runs/run-1/cancel"],
    ["POST", "/runs/run-1/resume"],
    ["POST", "/approvals/a/decide"],
    ["POST", "/webhooks/replay/d"]
  ] as const)("%s %s is refused", async (method, url) => {
    for (const headers of [{ host: "evil.example" }, { host: "localhost:3000", origin: "https://evil.example" }]) {
      expect((await loop.app.inject({ method, url, headers })).statusCode).toBe(403);
    }
    expect((await loop.app.inject({ method, url })).statusCode).not.toBe(403);
  });

  it("webhooks and probes may use a public name", async () => {
    expect((await deliver("/webhooks/github", "{}", sign("{}"), { host: "acp.example" })).statusCode).toBe(200);
    for (const url of ["/health", "/ready", "/metrics"]) {
      expect((await loop.app.inject({ url, headers: { host: "10.0.0.7:3000" } })).statusCode).toBe(200);
    }
  });
});

it("answers 400 to an approval decision that is not valid", async () => {
  const run_id = await (async () => {
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(approve);
    const id = await loop.submit({ risk_tier: "high" });
    await loop.drain();
    return id;
  })();
  const { run } = await loop.run(run_id);
  expect(run.state).toBe("awaiting_approval");
  expect((await loop.post(`/approvals/${run.waiting!.ref_id}/decide`, { decision: "maybe" })).status).toBe(400);
}, 60_000);

describe("a merged pull request (H2)", () => {
  const merge = (run_id: string) =>
    deliver(
      "/webhooks/github",
      JSON.stringify({ action: "closed", pull_request: { number: 7, merged: true, state: "closed", body: `Run ID: ${run_id}` } }),
      undefined,
      { "x-github-event": "pull_request" }
    );
  const jobs = async (queue: string) => {
    const { queueProcessors } = await import("../../apps/worker/src/processors/index.ts");
    return queueProcessors.find(({ name }) => name === queue)!.queue(loop.redis).getJobs(["waiting", "delayed", "prioritized"]);
  };
  const sync = async () => {
    const [job] = await jobs("sync-events");
    await job!.remove();
    await loop.deliver("sync-events", job!.data as never);
  };

  it("lets the waiting run go on at once, and only once", async () => {
    worker.edits = [write(RIGHT)];
    worker.state = "running";
    loop.verdicts.push(approve);
    const run_id = await loop.submit();
    const [first] = await jobs("run-task");
    await first!.remove();
    await loop.deliver("run-task", first!.data as never);
    expect((await loop.run(run_id)).run.state).toBe("waiting_for_external_event");

    worker.state = "completed";
    await merge(run_id);
    await sync();
    expect(await jobs("run-task")).toHaveLength(1);
    await loop.drain();
    expect((await loop.run(run_id)).run.state).toBe("completed");
    expect(loop.prompts).toHaveLength(1);

    await merge(run_id);
    await sync();
    expect(await jobs("run-task")).toHaveLength(0);
  }, 60_000);
});
