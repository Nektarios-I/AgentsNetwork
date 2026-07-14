import { describe, expect, it } from "vitest";
import { resolvePolicyConfig } from "../../packages/config-loader/src/policy-config.ts";
import { applyGitHubWebhookToProjection } from "../../packages/github-integration/src/webhook-projection.ts";

describe("A3 policy and webhook projection", () => {
  it("loads default-review-policy from YAML", () => {
    const policy = resolvePolicyConfig("default-review-policy");

    expect(policy.id).toBe("default-review-policy");
    expect(policy.review.minEvidenceLevel).toBe("sufficient");
    expect(policy.review.blockOnSeverities).toEqual(["high", "critical"]);
    expect(policy.review.blockOnVerdicts).toContain("reject");
  });

  it("applies github webhook events to an existing run projection", () => {
    const now = new Date().toISOString();
    const projection = {
      run: {
        id: "run-webhook-1",
        taskId: "task-1",
        adapterId: "copilot-pr",
        state: "submitted" as const,
        currentAttempt: 0,
        createdAt: now,
        updatedAt: now,
        metadata: {}
      },
      adapterRunId: "adapter-1",
      evidenceBundleId: "evidence-1",
      evidenceLevel: "partial" as const,
      nextAction: "complete" as const,
      workerSummary: "initial",
      events: [],
      updatedAt: now
    };

    const { projection: updated } = applyGitHubWebhookToProjection({
      projection,
      eventType: "pull_request",
      action: "opened",
      payload: {
        pull_request: {
          number: 42,
          html_url: "https://github.com/acme/demo/pull/42",
          state: "open",
          merged: false
        }
      }
    });

    expect(updated.events.some((event) => event.source === "github")).toBe(true);
    expect(updated.run.state).toBe("running");
    expect((updated.run.metadata as { githubPullRequest?: { number?: number } }).githubPullRequest?.number).toBe(42);
  });
});
