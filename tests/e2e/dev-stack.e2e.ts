import { afterAll, beforeAll, describe, expect, it } from "vitest";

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
}

interface RunEvent {
  id: string;
  runId: string;
  type: string;
  source: string;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("dev stack e2e", () => {
  let stack: E2eStack;

  beforeAll(async () => {
    const harness = await import("../../scripts/e2e-stack.mjs");
    stack = (await harness.startE2eStack({
      httpPort: Number.parseInt(process.env.ACP_E2E_HTTP_PORT ?? "3099", 10)
    })) as E2eStack;
  }, 90_000);

  afterAll(async () => {
    const harness = await import("../../scripts/e2e-stack.mjs");
    await harness.stopE2eStack(stack);
  });

  it(
    "submits a task over HTTP and reaches a terminal run state via worker processing",
    async () => {
      const taskId = `task-e2e-${Date.now()}`;
      const submitResponse = await fetch(`${stack.baseUrl}/tasks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-correlation-id": taskId
        },
        body: JSON.stringify({
          id: taskId,
          objective: "E2E dev stack validation task",
          targetRepository: {
            owner: "e2e",
            name: "sandbox"
          },
          workerAdapterId: "copilot-pr",
          policyProfile: "default-review-policy",
          evidenceRequirements: [],
          constraints: [],
          metadata: {
            source: "dev-stack.e2e"
          }
        })
      });

      expect(submitResponse.status).toBe(201);

      const submitBody = (await submitResponse.json()) as TaskSubmitResponse;
      expect(submitBody.taskId).toBe(taskId);
      expect(submitBody.runId).toMatch(/^run-/);

      const startedAt = Date.now();
      let latestRun: RunRecord | undefined;

      while (Date.now() - startedAt < 30_000) {
        const statusResponse = await fetch(`${stack.baseUrl}/runs/${encodeURIComponent(submitBody.runId)}`);
        expect(statusResponse.status).toBe(200);

        latestRun = (await statusResponse.json()) as RunRecord;

        if (TERMINAL_RUN_STATES.has(latestRun.state)) {
          break;
        }

        await sleep(500);
      }

      expect(latestRun).toBeDefined();
      expect(TERMINAL_RUN_STATES.has(latestRun!.state)).toBe(true);
      expect(Date.now() - startedAt).toBeLessThan(30_000);

      const eventsResponse = await fetch(`${stack.baseUrl}/runs/${encodeURIComponent(submitBody.runId)}/events`);
      expect(eventsResponse.status).toBe(200);

      const events = (await eventsResponse.json()) as RunEvent[];
      expect(events.length).toBeGreaterThan(0);
      expect(events.some((event) => event.type === "run_queued")).toBe(true);
      expect(events.some((event) => event.source === "worker")).toBe(true);

      const workerOutcome = latestRun?.metadata?.workerOutcome as { nextAction?: string } | undefined;
      expect(workerOutcome?.nextAction).toBeTruthy();
    },
    35_000
  );

  it(
    "accepts unsigned github webhook and records github-sourced run events",
    async () => {
      const taskId = `task-webhook-e2e-${Date.now()}`;
      const submitResponse = await fetch(`${stack.baseUrl}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: taskId,
          objective: "Webhook e2e task",
          targetRepository: { owner: "e2e", name: "sandbox" },
          workerAdapterId: "copilot-pr",
          policyProfile: "default-review-policy",
          evidenceRequirements: [],
          constraints: [],
          metadata: {}
        })
      });

      expect(submitResponse.status).toBe(201);
      const submitBody = (await submitResponse.json()) as TaskSubmitResponse;

      const startedAt = Date.now();
      while (Date.now() - startedAt < 20_000) {
        const statusResponse = await fetch(`${stack.baseUrl}/runs/${encodeURIComponent(submitBody.runId)}`);
        const run = (await statusResponse.json()) as RunRecord;
        if (TERMINAL_RUN_STATES.has(run.state)) {
          break;
        }
        await sleep(400);
      }

      const webhookResponse = await fetch(`${stack.baseUrl}/webhooks/github`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-GitHub-Event": "pull_request",
          "X-GitHub-Delivery": `delivery-${Date.now()}`
        },
        body: JSON.stringify({
          action: "opened",
          issue: {
            body: `Run ID: ${submitBody.runId}`
          },
          pull_request: {
            number: 99,
            html_url: "https://github.com/e2e/sandbox/pull/99",
            state: "open",
            merged: false
          },
          repository: {
            owner: { login: "e2e" },
            name: "sandbox"
          }
        })
      });

      expect(webhookResponse.status).toBe(200);
      const webhookBody = (await webhookResponse.json()) as { accepted: boolean; runId: string };
      expect(webhookBody.accepted).toBe(true);
      expect(webhookBody.runId).toBe(submitBody.runId);

      const webhookWaitStart = Date.now();
      let events: RunEvent[] = [];
      while (Date.now() - webhookWaitStart < 10_000) {
        const eventsResponse = await fetch(`${stack.baseUrl}/runs/${encodeURIComponent(submitBody.runId)}/events`);
        events = (await eventsResponse.json()) as RunEvent[];
        if (events.some((event) => event.source === "github")) {
          break;
        }
        await sleep(400);
      }

      expect(events.some((event) => event.source === "github")).toBe(true);
    },
    45_000
  );

  it(
    "completes a remediation cycle when reviewSimulation is remediate-once",
    async () => {
      const taskId = `task-remediation-e2e-${Date.now()}`;
      const submitResponse = await fetch(`${stack.baseUrl}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: taskId,
          objective: "Remediation cycle e2e task",
          targetRepository: { owner: "e2e", name: "sandbox" },
          workerAdapterId: "copilot-pr",
          policyProfile: "default-review-policy",
          evidenceRequirements: [],
          constraints: [],
          metadata: { reviewSimulation: "remediate-once" }
        })
      });

      expect(submitResponse.status).toBe(201);
      const submitBody = (await submitResponse.json()) as TaskSubmitResponse;

      const startedAt = Date.now();
      let latestRun: RunRecord | undefined;

      while (Date.now() - startedAt < 45_000) {
        const statusResponse = await fetch(`${stack.baseUrl}/runs/${encodeURIComponent(submitBody.runId)}`);
        latestRun = (await statusResponse.json()) as RunRecord;

        if (TERMINAL_RUN_STATES.has(latestRun.state)) {
          break;
        }

        await sleep(500);
      }

      expect(latestRun).toBeDefined();
      expect(latestRun!.state).toBe("completed");

      const eventsResponse = await fetch(`${stack.baseUrl}/runs/${encodeURIComponent(submitBody.runId)}/events`);
      const events = (await eventsResponse.json()) as RunEvent[];

      expect(events.some((event) => event.type === "remediation_requested")).toBe(true);
      expect(events.some((event) => event.type === "run_completed")).toBe(true);
    },
    50_000
  );
});
