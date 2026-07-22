import { describe, expect, it } from "vitest";
import { createInMemoryMetricRegistry, renderPrometheusMetrics } from "../../packages/observability/src/index.ts";
import { normalizeCursorWebhookEvent } from "../../packages/adapter-cursor-agent/src/cursor-webhook-events.ts";
import { applyCursorWebhookToProjection } from "../../packages/adapter-cursor-agent/src/cursor-webhook-projection.ts";

describe("A9 observability and cursor webhooks", () => {
  it("renders prometheus text from in-memory counters", () => {
    const registry = createInMemoryMetricRegistry();
    registry.incrementCounter("acp_tasks_submitted_total", 3);

    const body = renderPrometheusMetrics(registry, "control-plane");
    expect(body).toContain("acp_info{service=\"control-plane\"} 1");
    expect(body).toContain("acp_tasks_submitted_total 3");
  });

  it("normalizes cursor webhook payloads", () => {
    const event = normalizeCursorWebhookEvent({
      runId: "run-abc",
      adapterRunId: "cursor-run-1",
      status: "finished",
      pullRequestUrl: "https://github.com/acme/demo/pull/9"
    });

    expect(event?.runId).toBe("run-abc");
    expect(event?.status).toBe("finished");
    expect(event?.pullRequestUrl).toContain("/pull/9");
  });

  it("applies terminal cursor webhook and marks adapter poll complete", () => {
    const now = new Date().toISOString();
    const result = applyCursorWebhookToProjection(
      {
        run: {
          id: "run-abc",
          taskId: "task-1",
          adapterId: "cursor-agent",
          state: "waiting_for_external_event",
          currentAttempt: 0,
          createdAt: now,
          updatedAt: now,
          metadata: {}
        },
        adapterRunId: "cursor-run-1",
        evidenceBundleId: "",
        evidenceLevel: "minimal",
        nextAction: "retry",
        workerSummary: "waiting",
        events: [],
        updatedAt: now
      },
      {
        runId: "run-abc",
        adapterRunId: "cursor-run-1",
        status: "finished",
        payload: {}
      }
    );

    expect(result.shouldResumeRunTask).toBe(true);
    expect(result.projection.run.state).toBe("collecting_evidence");
    expect(
      (result.projection.run.metadata?.adapterPoll as { completedAt?: string; source?: string }).source
    ).toBe("cursor-webhook");
  });
});
