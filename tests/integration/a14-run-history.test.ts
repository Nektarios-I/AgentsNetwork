import { describe, expect, it } from "vitest";
import { readCheckRunSnapshot } from "../../packages/github-integration/src/github-webhook-mapper.ts";
import { applyGitHubWebhookToProjection } from "../../packages/github-integration/src/webhook-projection.ts";

describe("A14 run history and GitHub checks", () => {
  it("reads check_run snapshot fields from webhook payload", () => {
    const snapshot = readCheckRunSnapshot({
      check_run: {
        name: "ci",
        status: "completed",
        conclusion: "success",
        html_url: "https://github.com/acme/demo/runs/1"
      }
    });

    expect(snapshot?.name).toBe("ci");
    expect(snapshot?.conclusion).toBe("success");
  });

  it("stores githubCheckRun metadata on projection updates", () => {
    const now = new Date().toISOString();
    const result = applyGitHubWebhookToProjection({
      projection: {
        run: {
          id: "run-1",
          taskId: "task-1",
          adapterId: "copilot-pr",
          state: "running",
          currentAttempt: 0,
          createdAt: now,
          updatedAt: now,
          metadata: {}
        },
        adapterRunId: "adapter-1",
        evidenceBundleId: "",
        evidenceLevel: "minimal",
        nextAction: "retry",
        workerSummary: "waiting",
        events: [],
        updatedAt: now
      },
      eventType: "check_run",
      action: "completed",
      payload: {
        check_run: {
          name: "ci",
          status: "completed",
          conclusion: "failure"
        }
      }
    });

    expect(result.projection.run.metadata?.githubCheckRun).toEqual({
      name: "ci",
      status: "completed",
      conclusion: "failure"
    });
  });
});
