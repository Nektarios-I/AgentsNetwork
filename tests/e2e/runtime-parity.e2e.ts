import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startE2eStack, stopE2eStack } from "../../scripts/e2e-stack.mjs";

const ADAPTER_IDS = ["copilot-pr", "cursor-agent", "aider", "claude-code", "gemini-cli", "continue"];

interface RunView {
  state: string;
  next_action?: string;
  cycle?: number;
  worker_summary?: string;
  waiting?: { kind: string; reason?: string };
  active_policy?: { id: string; source: string; digest: string };
}

function digestOf(policy: string) {
  const raw = readFileSync(join(process.cwd(), "config", "policies", `${policy}.yaml`), "utf8");
  return createHash("sha256").update(raw).digest("hex").slice(0, 12);
}

/** Starts the apps through their own package scripts, so paths and Node flags match real use. */
describe("real control-plane and worker", () => {
  let stack: Awaited<ReturnType<typeof startE2eStack>>;

  beforeAll(async () => {
    // autonomy-m6 uses 3209 to 3229 at the same time.
    stack = await startE2eStack({ httpPort: 3239 });
  }, 90_000);

  afterAll(async () => {
    await stopE2eStack(stack);
  });

  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${stack.baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body)
    });

  const submit = (adapter: string, policy: string, metadata: Record<string, unknown> = {}) =>
    post("/tasks", {
      id: `task-parity-${adapter}-${policy}-${Date.now()}`,
      objective: `Runtime parity check for ${adapter} with ${policy} ${JSON.stringify(metadata)}`,
      targetRepository: { owner: "acme", name: "demo" },
      workerAdapterId: adapter,
      policyProfile: policy,
      metadata
    });

  const readRun = async (runId: string) =>
    (await (await fetch(`${stack.baseUrl}/runs/${runId}`)).json()) as RunView;

  async function settle(runId: string, ready = (run: RunView) => !["queued", "running", "submitted"].includes(run.state)) {
    const deadline = Date.now() + 30_000;
    let run = await readRun(runId);
    while (!ready(run) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      run = await readRun(runId);
    }
    return run;
  }

  it("loads all six adapters", async () => {
    const results = await Promise.all(
      ADAPTER_IDS.map(async (adapter) => {
        const { runId } = (await (await submit(adapter, "local-dev-policy")).json()) as { runId: string };
        const run = await settle(runId);
        return { adapter, loaded: run.state !== "failed", summary: run.worker_summary };
      })
    );
    expect(results.filter((result) => !result.loaded)).toEqual([]);
  }, 60_000);

  it.each(["local-dev-policy", "default-review-policy", "strict-review-policy"])(
    "records %s as the active policy",
    async (policy) => {
      const { runId } = (await (await submit("cursor-agent", policy)).json()) as { runId: string };
      const run = await settle(runId);
      expect(run.active_policy).toEqual({ id: policy, source: `policies/${policy}.yaml`, digest: digestOf(policy) });
    },
    45_000
  );

  it("does not let strict-review-policy complete a run without strong evidence", async () => {
    const { runId } = (await (await submit("copilot-pr", "strict-review-policy")).json()) as { runId: string };
    const run = await settle(runId);
    expect(run.state).toBe("awaiting_human");
  }, 45_000);

  it("never completes a run whose worker failed, and does not review it (C7)", async () => {
    const { runId } = (await (
      await submit("cursor-agent", "local-dev-policy", { workerSimulation: "fail" })
    ).json()) as { runId: string };
    const run = await settle(runId);
    expect(run.state).toBe("failed");
    expect(run.worker_summary).toContain("did not succeed");
  }, 45_000);

  it("sends failed tests back to the worker, then completes (H7, C3)", async () => {
    const { runId } = (await (
      await submit("cursor-agent", "local-dev-policy", { testSimulation: "fail-once" })
    ).json()) as { runId: string };
    const run = await settle(runId, (candidate) => candidate.state === "completed");
    expect(run).toMatchObject({ state: "completed", cycle: 1 });
  }, 45_000);

  it("rejects a misspelled policy with a clear error", async () => {
    const response = await submit("cursor-agent", "strict-reveiw-policy");
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: "policy_not_found",
      message: expect.stringContaining("strict-review-policy")
    });
  });

  it("restarts evaluation when a required GitHub check arrives late", async () => {
    const { runId } = (await (await submit("cursor-agent", "default-review-policy")).json()) as { runId: string };
    const waiting = await settle(runId);
    expect(waiting).toMatchObject({ state: "waiting_for_external_event", waiting: { kind: "checks" } });

    const repository = { name: "demo", owner: { login: "acme" } };
    await post(
      "/webhooks/github",
      { action: "synchronize", repository, pull_request: { number: 41, body: `Run ID: ${runId}` } },
      { "x-github-event": "pull_request", "x-github-delivery": `pr-${runId}` }
    );
    await post(
      "/webhooks/github",
      {
        action: "completed",
        repository,
        check_run: { name: "ci", status: "completed", conclusion: "success", pull_requests: [{ number: 41 }] }
      },
      { "x-github-event": "check_run", "x-github-delivery": `check-${runId}` }
    );

    const run = await settle(runId, (candidate) => candidate.state === "completed");
    expect(run.state).toBe("completed");
  }, 60_000);
});
