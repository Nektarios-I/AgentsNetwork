import { describe, expect, it } from "vitest";
import { resolveIntegrationConfiguration } from "../../packages/config-loader/src/integration-config.ts";
import { createReviewerFromConfig } from "../../packages/reviewer-perplexity/src/reviewer-factory.ts";
import { normalizeGitHubWebhookEvent } from "../../packages/github-integration/src/github-webhook-events.ts";

describe("A3 integration modes", () => {
  it("defaults to stub mode when secrets are absent", () => {
    const config = resolveIntegrationConfiguration({
      NODE_ENV: "development",
      ACP_GITHUB_TOKEN: "",
      ACP_PERPLEXITY_API_KEY: ""
    });

    expect(config.github.mode).toBe("stub");
    expect(config.perplexity.mode).toBe("stub");
    expect(config.github.allowUnsignedWebhooks).toBe(true);
  });

  it("switches to live mode when secrets are present", () => {
    const config = resolveIntegrationConfiguration({
      NODE_ENV: "development",
      ACP_GITHUB_TOKEN: "ghp_test",
      ACP_PERPLEXITY_API_KEY: "pplx_test",
      ACP_GITHUB_WEBHOOK_SECRET: "secret"
    });

    expect(config.github.mode).toBe("live");
    expect(config.github.authMethod).toBe("pat");
    expect(config.perplexity.mode).toBe("live");
    expect(config.github.allowUnsignedWebhooks).toBe(false);
  });

  it("switches to live app auth when GitHub App credentials are present", () => {
    const config = resolveIntegrationConfiguration({
      NODE_ENV: "development",
      ACP_GITHUB_APP_ID: "12345",
      ACP_GITHUB_APP_PRIVATE_KEY: "-----BEGIN RSA PRIVATE KEY-----\\nabc\\n-----END RSA PRIVATE KEY-----",
      ACP_GITHUB_APP_INSTALLATION_ID: "98765"
    });

    expect(config.github.mode).toBe("live");
    expect(config.github.authMethod).toBe("app");
  });

  it("returns stub reviewer decision without API key", async () => {
    const reviewer = createReviewerFromConfig({ mode: "stub" });
    const decision = await reviewer.review(
      {
        id: "review-1",
        taskId: "task-1",
        runId: "run-1",
        policyProfile: "default-review-policy",
        evidenceBundleId: "evidence-1",
        summary: "Review test",
        createdAt: new Date().toISOString()
      },
      {
        id: "evidence-1",
        runId: "run-1",
        taskId: "task-1",
        adapterId: "copilot-pr",
        level: "partial",
        collectedAt: new Date().toISOString(),
        diffs: [],
        logs: [],
        testResults: [],
        references: ["ref-1"],
        metadata: {}
      },
      {
        id: "default-review-policy",
        review: {
          requireStructuredVerdict: true,
          minEvidenceLevel: "partial",
          allowApproveWithNotes: true,
          autoApproveMaxSeverity: "low",
          blockOnSeverities: ["high", "critical"],
          blockOnVerdicts: ["reject"]
        },
        actions: {}
      }
    );

    expect(reviewer.mode).toBe("stub");
    expect(decision.decision.verdict).toBe("approve_with_notes");
    expect(decision.usage?.source).toBe("unavailable");
  });

  it("extracts run id from github issue body", () => {
    const normalized = normalizeGitHubWebhookEvent("issues", {
      action: "opened",
      issue: {
        body: "Task ID: task-1\nRun ID: run-abc-123\nObjective: test"
      },
      repository: {
        owner: { login: "acme" },
        name: "demo"
      }
    });

    expect(normalized.runId).toBe("run-abc-123");
    expect(normalized.repository).toEqual({ owner: "acme", name: "demo" });
  });
});
