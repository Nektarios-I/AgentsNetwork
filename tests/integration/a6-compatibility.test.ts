import { describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { AdapterRunRecordStore } from "../../packages/persistence/src/adapter-run-record-store.ts";
import { meetsMinEvidenceLevel } from "../../packages/orchestrator/src/evidence-level.ts";
import { evaluateReviewGate } from "../../packages/orchestrator/src/review-gate.ts";
import { deriveAdapterEvidenceLevel } from "../../packages/evidence/src/evidence-level.ts";
import { buildFollowupContextFromProjection } from "../../apps/worker/src/integration/followup-context.ts";
import { createGitHubAppJwt } from "../../packages/github-integration/src/github-app-auth.ts";
import { resolveIntegrationConfiguration } from "../../packages/config-loader/src/integration-config.ts";

class MemoryRedis {
  private readonly values = new Map<string, string>();

  async set(key: string, value: string): Promise<void> {
    this.values.set(key, value);
  }

  async get(key: string): Promise<string | null> {
    return this.values.get(key) ?? null;
  }
}

describe("A6 compatibility and cross-batch integration", () => {
  it("persists and patches adapter run records in Redis", async () => {
    const store = new AdapterRunRecordStore(new MemoryRedis());

    await store.save({
      adapterRunId: "copilot-run-1",
      adapterId: "copilot-pr",
      owner: "acme",
      repo: "demo",
      issueNumber: 42
    });

    const patched = await store.patch("copilot-run-1", { prNumber: 7 });
    expect(patched?.prNumber).toBe(7);
    expect(patched?.issueNumber).toBe(42);
  });

  it("derives sufficient evidence when references and summary exist", () => {
    expect(deriveAdapterEvidenceLevel({ summary: "running" }, 3)).toBe("sufficient");
    expect(meetsMinEvidenceLevel("sufficient", "sufficient")).toBe(true);
    expect(meetsMinEvidenceLevel("partial", "sufficient")).toBe(false);
  });

  it("enforces policy minEvidenceLevel in review gate", () => {
    const blocked = evaluateReviewGate(
      { level: "partial" } as any,
      { verdict: "approve", severity: "none" } as any,
      {
        id: "default-review-policy",
        review: {
          requireStructuredVerdict: true,
          minEvidenceLevel: "sufficient",
          allowApproveWithNotes: true,
          autoApproveMaxSeverity: "low",
          blockOnSeverities: [],
          blockOnVerdicts: []
        },
        actions: {}
      }
    );

    expect(blocked.allowed).toBe(false);
  });

  it("builds remediation follow-up context from projection metadata", () => {
    const context = buildFollowupContextFromProjection(
      {
        run: {
          id: "run-1",
          taskId: "task-1",
          adapterId: "copilot-pr",
          state: "running",
          currentAttempt: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          metadata: {
            adapterSubmissionResult: {
              externalIds: { github_issue: "15" }
            },
            githubPullRequest: { number: 99 }
          }
        },
        adapterRunId: "copilot-run-1",
        evidenceBundleId: "evidence-1",
        evidenceLevel: "sufficient",
        nextAction: "remediate",
        workerSummary: "test",
        events: [],
        updatedAt: new Date().toISOString()
      },
      {
        id: "task-1",
        objective: "test",
        targetRepository: { owner: "acme", name: "demo" },
        workerAdapterId: "copilot-pr",
        policyProfile: "default-review-policy",
        evidenceRequirements: [],
        constraints: [],
        metadata: {}
      }
    );

    expect(context?.github?.owner).toBe("acme");
    expect(context?.github?.issueNumber).toBe(15);
    expect(context?.github?.prNumber).toBe(99);
  });

  it("switches github integration to live app auth when app credentials are set", () => {
    const config = resolveIntegrationConfiguration({
      NODE_ENV: "development",
      ACP_GITHUB_APP_ID: "12345",
      ACP_GITHUB_APP_PRIVATE_KEY: "-----BEGIN RSA PRIVATE KEY-----\\nabc\\n-----END RSA PRIVATE KEY-----",
      ACP_GITHUB_APP_INSTALLATION_ID: "98765"
    });

    expect(config.github.mode).toBe("live");
    expect(config.github.authMethod).toBe("app");
  });

  it("creates a structured GitHub App JWT", () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
    const jwt = createGitHubAppJwt("12345", pem);
    expect(jwt.split(".")).toHaveLength(3);
  });
});
