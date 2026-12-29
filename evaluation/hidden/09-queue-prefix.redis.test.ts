import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { resolveE2eRedisUrl, startE2eStack, stopE2eStack } from "../../scripts/e2e-stack.mjs";

const { Redis } = createRequire(join(process.cwd(), "apps/worker/package.json"))("ioredis");
const NAMES = ["run-task", "review-task", "sync-events", "remediation", "adapter-poll", "cancel-run"];
const url = resolveE2eRedisUrl();
const redis = new Redis(url);

function probe(mode: "add" | "look", prefix?: string, wait_ms = 0): Record<string, { key: string; left: number }> {
  const { ACP_QUEUE_PREFIX: _none, ...env } = process.env;
  const out = execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(import.meta.dirname, "queue-probe.ts"), mode, String(wait_ms)], {
    encoding: "utf8",
    env: { ...env, PROBE_REDIS_URL: url, ...(prefix ? { ACP_QUEUE_PREFIX: prefix } : {}) }
  });
  return JSON.parse(out.trim().split("\n").at(-1)!);
}

let stack: Awaited<ReturnType<typeof startE2eStack>>;
beforeAll(async () => {
  await redis.flushdb();
  stack = await startE2eStack({
    httpPort: Number(process.env.ACP_E2E_HTTP_PORT ?? 3099) + 160,
    envOverrides: { ACP_QUEUE_PREFIX: "alpha" }
  });
}, 90_000);
afterAll(async () => {
  await stopE2eStack(stack);
  redis.disconnect();
});

it("keeps today's keys without the setting", () => {
  const queues = probe("look");
  expect(Object.fromEntries(NAMES.map((name) => [name, queues[name]!.key]))).toEqual(
    Object.fromEntries(NAMES.map((name) => [name, `bull:${name}:`]))
  );
});

it("gives every stack its own six queues", () => {
  const keys = [undefined, "alpha", "beta"].flatMap((prefix) => Object.values(probe("look", prefix)).map(({ key }) => key));
  expect(new Set(keys).size).toBe(18);
});

it("a stack processes the jobs of all its queues, and none of another stack", () => {
  const own = probe("add", "alpha", 20_000);
  expect(NAMES.filter((name) => own[name]!.left > 0)).toEqual([]);
  for (const other of [probe("add", undefined, 5_000), probe("add", "beta", 5_000)]) {
    expect(NAMES.filter((name) => other[name]!.left === 0)).toEqual([]);
  }
}, 180_000);

it("the control plane of that stack uses them too", async () => {
  await redis.flushdb();
  const response = await fetch(`${stack.baseUrl}/tasks`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id: "task-prefix", objective: "x", targetRepository: { owner: "acme", name: "demo" }, workerAdapterId: "cursor-agent",
      policyProfile: "default-review-policy", risk_tier: "low"
    })
  });
  expect(response.status).toBe(201);
  const { runId } = (await response.json()) as { runId: string };
  let state = "queued";
  for (let index = 0; index < 60 && ["queued", "created"].includes(state); index += 1) {
    await new Promise((done) => setTimeout(done, 250));
    state = ((await (await fetch(`${stack.baseUrl}/runs/${runId}`)).json()) as { state: string }).state;
  }
  expect(["queued", "created"]).not.toContain(state);
  expect(await redis.keys("bull:run-task:*")).toEqual([]);
});

it("is documented", () => {
  expect(readFileSync(".env.example", "utf8")).toContain("ACP_QUEUE_PREFIX");
});
