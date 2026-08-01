import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * M6 real-stack reliability suites.
 * Suites are sequential because all e2e stacks share Redis BullMQ queue names;
 * parallel workers from other stacks can otherwise steal jobs and drop env-specific
 * deadline behavior (see docs/ACP_AUTONOMY_M6_REDIS_PERSISTENCE_ASSUMPTIONS.md).
 */
const TERMINAL_RUN_STATES = new Set(["completed", "failed", "cancelled", "escalated"]);

interface E2eStack {
  baseUrl: string;
  httpHost: string;
  httpPort: number;
  sessionPath: string;
  processes: Record<string, { name: string; pid?: number; log: string }>;
}

interface TaskSubmitResponse {
  taskId: string;
  runId: string;
}

interface RunRecord {
  id: string;
  taskId: string;
  state: string;
  metadata?: Record<string, unknown>;
  next_action?: string;
  cycle?: number;
  waiting?: { kind: string; ref_id: string };
}

interface HumanRequestRecord {
  id: string;
  status: string;
  deadline?: string;
  kind?: string;
  run_id: string;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForRunState(baseUrl: string, runId: string, opts: { timeoutMs: number }) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < opts.timeoutMs) {
    const statusResponse = await fetch(`${baseUrl}/runs/${encodeURIComponent(runId)}`);
    expect(statusResponse.status).toBe(200);
    const latestRun = (await statusResponse.json()) as RunRecord;
    if (TERMINAL_RUN_STATES.has(latestRun.state)) {
      return latestRun;
    }
    if (latestRun.state === "awaiting_approval" || latestRun.state === "awaiting_human") {
      return latestRun;
    }
    await sleep(300);
  }

  throw new Error(`Timed out waiting for run ${runId} to reach waiting/terminal state.`);
}

async function fetchRunEvents(baseUrl: string, runId: string) {
  const eventsResponse = await fetch(`${baseUrl}/runs/${encodeURIComponent(runId)}/events`);
  expect(eventsResponse.status).toBe(200);
  return (await eventsResponse.json()) as Array<{ type: string; source: string; payload?: unknown }>;
}

async function startStack(portOffset: number, envOverrides: Record<string, string>) {
  const harness = await import("../../scripts/e2e-stack.mjs");
  return (await harness.startE2eStack({
    httpPort: Number.parseInt(process.env.ACP_E2E_HTTP_PORT ?? "3099", 10) + portOffset,
    envOverrides: {
      ACP_GITHUB_TOKEN: "",
      ACP_GITHUB_APP_ID: "",
      ACP_GITHUB_APP_PRIVATE_KEY: "",
      ACP_GITHUB_APP_INSTALLATION_ID: "",
      ACP_PERPLEXITY_API_KEY: "",
      ACP_CURSOR_API_KEY: "",
      ...envOverrides
    }
  })) as E2eStack;
}

async function stopStack(stack: E2eStack | undefined) {
  if (!stack) return;
  const harness = await import("../../scripts/e2e-stack.mjs");
  await harness.stopE2eStack(stack);
}

describe.sequential("M6 e2e reliability matrix", () => {
  describe("approval expiry escalates waiting runs", () => {
    let stack: E2eStack;

    beforeAll(async () => {
      stack = await startStack(110, {
        ACP_STUB_REVIEWER_VERDICT: "",
        ACP_APPROVAL_EXPIRES_MS: "1000",
        ACP_HUMAN_REQUEST_DEADLINE_MS: "1000"
      });
    }, 90_000);

    afterAll(async () => {
      await stopStack(stack);
    });

    it("expires pending approval and escalates waiting run", async () => {
      const taskId = `task-m6-approval-expiry-${Date.now()}`;

      const submitResponse = await fetch(`${stack.baseUrl}/tasks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-correlation-id": taskId
        },
        body: JSON.stringify({
          id: taskId,
          objective: "M6 e2e approval expiry",
          targetRepository: { owner: "e2e", name: "sandbox" },
          workerAdapterId: "copilot-pr",
          policyProfile: "local-dev-policy",
          evidenceRequirements: [],
          constraints: [],
          risk_tier: "high",
          metadata: { source: "m6-approval-expiry-e2e" }
        })
      });

      expect(submitResponse.status).toBe(201);
      const submitBody = (await submitResponse.json()) as TaskSubmitResponse;

      const runAtWait = await waitForRunState(stack.baseUrl, submitBody.runId, { timeoutMs: 30_000 });
      if (runAtWait.state === "failed") {
        const events = await fetchRunEvents(stack.baseUrl, submitBody.runId);
        const last = events.slice(-15).map((e) => `${e.type}(${e.source})`);
        throw new Error(`Run failed unexpectedly. lastEvents=${JSON.stringify(last)}`);
      }
      expect(runAtWait.state).toBe("awaiting_approval");
      expect(runAtWait.waiting?.kind).toBe("approval");

      const approvalsResponse = await fetch(
        `${stack.baseUrl}/runs/${encodeURIComponent(submitBody.runId)}/approvals`
      );
      expect(approvalsResponse.status).toBe(200);
      const approvals = (await approvalsResponse.json()) as Array<{
        id: string;
        status: string;
        expires_at?: string;
      }>;
      const pending = approvals.find((a) => a.status === "pending" || a.status === "open");
      expect(pending).toBeDefined();
      expect(pending!.expires_at).toBeTruthy();

      const deadlineMs = Date.parse(pending!.expires_at!);
      const remaining = Math.max(0, deadlineMs - Date.now()) + 250;
      await sleep(Math.min(remaining, 10_000));

      await fetch(`${stack.baseUrl}/approvals/${encodeURIComponent(pending!.id)}`);

      const decideResponse = await fetch(`${stack.baseUrl}/approvals/${encodeURIComponent(pending!.id)}/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "approve", decided_by: "human" })
      });

      expect(decideResponse.status).toBe(409);
      const decideBody = (await decideResponse.json()) as { message?: string };
      expect(decideBody.message ?? "").toContain("expired");

      const updatedRunResponse = await fetch(`${stack.baseUrl}/runs/${encodeURIComponent(submitBody.runId)}`);
      expect(updatedRunResponse.status).toBe(200);
      const updatedRun = (await updatedRunResponse.json()) as RunRecord;
      expect(updatedRun.state).toBe("escalated");
    }, 40_000);
  });

  describe("human deadline expiry escalates waiting runs", () => {
    let stack: E2eStack;

    beforeAll(async () => {
      stack = await startStack(120, {
        ACP_STUB_REVIEWER_VERDICT: "request_changes",
        ACP_HUMAN_REQUEST_DEADLINE_MS: "3000",
        ACP_APPROVAL_EXPIRES_MS: "3000"
      });
    }, 90_000);

    afterAll(async () => {
      await stopStack(stack);
    });

    it("expires waiting human request and escalates the run", async () => {
      const taskId = `task-m6-human-expiry-${Date.now()}`;

      const submitResponse = await fetch(`${stack.baseUrl}/tasks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-correlation-id": taskId
        },
        body: JSON.stringify({
          id: taskId,
          objective: "M6 e2e human deadline expiry",
          targetRepository: { owner: "e2e", name: "sandbox" },
          workerAdapterId: "copilot-pr",
          policyProfile: "local-dev-policy",
          evidenceRequirements: [],
          constraints: [],
          risk_tier: "critical",
          metadata: { source: "m6-human-expiry-e2e" }
        })
      });

      expect(submitResponse.status).toBe(201);
      const submitBody = (await submitResponse.json()) as TaskSubmitResponse;

      const runAtWait = await waitForRunState(stack.baseUrl, submitBody.runId, { timeoutMs: 30_000 });
      if (runAtWait.state === "failed") {
        const events = await fetchRunEvents(stack.baseUrl, submitBody.runId);
        const last = events.slice(-15).map((e) => `${e.type}(${e.source})`);
        throw new Error(`Run failed unexpectedly. lastEvents=${JSON.stringify(last)}`);
      }
      expect(runAtWait.state).toBe("awaiting_human");
      expect(runAtWait.waiting?.kind).toBe("human");

      const hrResponse = await fetch(
        `${stack.baseUrl}/runs/${encodeURIComponent(submitBody.runId)}/human-requests`
      );
      expect(hrResponse.status).toBe(200);
      const humanRequests = (await hrResponse.json()) as HumanRequestRecord[];
      const openHuman = humanRequests.find((r) => r.status === "open" || r.status === "deferred");
      expect(openHuman).toBeDefined();
      expect(openHuman!.deadline).toBeTruthy();

      const deadlineMs = Date.parse(openHuman!.deadline!);
      expect(Number.isFinite(deadlineMs)).toBe(true);
      const remaining = Math.max(0, deadlineMs - Date.now()) + 100;
      await sleep(Math.min(remaining, 10_000));

      const attentionResponse = await fetch(`${stack.baseUrl}/attention`);
      expect(attentionResponse.status).toBe(200);

      const startedAt = Date.now();
      let latestRun: RunRecord | undefined;
      while (Date.now() - startedAt < 10_000) {
        const updatedRunResponse = await fetch(`${stack.baseUrl}/runs/${encodeURIComponent(submitBody.runId)}`);
        expect(updatedRunResponse.status).toBe(200);
        latestRun = (await updatedRunResponse.json()) as RunRecord;
        if (latestRun.state === "escalated") break;
        await sleep(300);
      }

      expect(latestRun).toBeDefined();
      expect(latestRun!.state).toBe("escalated");
    }, 60_000);
  });

  describe("long-loop remediation under maxCycles", () => {
    let stack: E2eStack;

    beforeAll(async () => {
      // local-dev medium: min(remediation.maxCycles=5, risk.max_remediation_cycles=5) = 5
      stack = await startStack(130, {
        ACP_STUB_REVIEWER_VERDICT: "request_changes",
        ACP_HUMAN_REQUEST_DEADLINE_MS: "60000",
        ACP_APPROVAL_EXPIRES_MS: "60000"
      });
    }, 90_000);

    afterAll(async () => {
      await stopStack(stack);
    });

    it("remediates across multiple cycles then awaits human at maxCycles boundary", async () => {
      const taskId = `task-m6-long-loop-${Date.now()}`;

      const submitResponse = await fetch(`${stack.baseUrl}/tasks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-correlation-id": taskId
        },
        body: JSON.stringify({
          id: taskId,
          objective: "M6 e2e long-loop remediation under maxCycles",
          targetRepository: { owner: "e2e", name: "sandbox" },
          workerAdapterId: "copilot-pr",
          policyProfile: "local-dev-policy",
          evidenceRequirements: [],
          constraints: [],
          risk_tier: "medium",
          metadata: { source: "m6-long-loop-e2e" }
        })
      });

      expect(submitResponse.status).toBe(201);
      const submitBody = (await submitResponse.json()) as TaskSubmitResponse;

      const startedAt = Date.now();
      let latestRun: RunRecord | undefined;
      let sawRemediation = false;

      while (Date.now() - startedAt < 90_000) {
        const statusResponse = await fetch(`${stack.baseUrl}/runs/${encodeURIComponent(submitBody.runId)}`);
        expect(statusResponse.status).toBe(200);
        latestRun = (await statusResponse.json()) as RunRecord;

        if (latestRun.state === "remediation_requested" || (latestRun.cycle ?? 0) > 0) {
          sawRemediation = true;
        }

        if (latestRun.state === "awaiting_human" || TERMINAL_RUN_STATES.has(latestRun.state)) {
          break;
        }

        await sleep(500);
      }

      expect(latestRun).toBeDefined();
      if (latestRun!.state === "failed") {
        const events = await fetchRunEvents(stack.baseUrl, submitBody.runId);
        const last = events.slice(-20).map((e) => `${e.type}(${e.source})`);
        throw new Error(`Run failed unexpectedly. lastEvents=${JSON.stringify(last)}`);
      }

      expect(sawRemediation).toBe(true);
      expect(latestRun!.state).toBe("awaiting_human");
      expect((latestRun!.cycle ?? 0) >= 1).toBe(true);

      const events = await fetchRunEvents(stack.baseUrl, submitBody.runId);
      const remediationCount = events.filter((event) => event.type === "remediation_requested").length;
      expect(remediationCount).toBeGreaterThanOrEqual(1);
    }, 100_000);
  });
});
