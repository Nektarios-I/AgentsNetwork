import { describe, expect, it } from "vitest";
import {
  collectGitHubCheckRuns,
  mergeGitHubCheckRunIntoMetadata,
  readCheckSuiteCheckRuns
} from "../../packages/github-integration/src/github-check-runs.ts";
import { applyGitHubWebhookToProjection } from "../../packages/github-integration/src/webhook-projection.ts";
import { evaluateGitHubCheckGate } from "../../packages/orchestrator/src/github-check-gate.ts";
import { ScaffoldCliAdapter } from "../../packages/adapter-sdk/src/scaffold-cli-adapter.ts";
import {
  isScaffoldCliAsyncEnabled,
  resolveScaffoldAdaptersConfiguration
} from "../../packages/config-loader/src/scaffold-adapter-config.ts";
import { shouldDeferForAsyncAdapterCompletion } from "../../apps/worker/src/integration/async-adapter.ts";
import { resolveIntegrationConfiguration } from "../../packages/config-loader/src/integration-config.ts";
import { claudeCodeManifest } from "../../packages/adapter-claude-code/src/manifest.ts";

const executionContext = {
  taskId: "task-1",
  runId: "run-1",
  adapterId: "claude-code",
  repository: { owner: "local", name: "dev" },
  workingDirectory: process.cwd(),
  environment: { objective: "test objective" },
  evidenceRequirements: []
};

describe("A16 scaffold async CLI", () => {
  it("defaults scaffold async mode to enabled", () => {
    expect(isScaffoldCliAsyncEnabled({})).toBe(true);
    expect(isScaffoldCliAsyncEnabled({ ACP_SCAFFOLD_CLI_ASYNC: "false" })).toBe(false);
  });

  it("includes asyncEnabled in scaffold configuration", () => {
    const config = resolveScaffoldAdaptersConfiguration({
      ACP_CLAUDE_CODE_CLI_COMMAND: "claude",
      ACP_SCAFFOLD_CLI_ASYNC: "false"
    });

    expect(config.asyncEnabled).toBe(false);
    expect(config.claudeCode.mode).toBe("live");
  });

  it("runs live scaffold CLI asynchronously by default", async () => {
    const adapter = new ScaffoldCliAdapter({
      adapterId: "claude-code",
      mode: "live",
      command: process.execPath,
      manifest: claudeCodeManifest,
      buildArgs: () => ["-e", "setTimeout(() => process.exit(0), 75)"]
    });

    const submission = await adapter.submitTask(executionContext);
    expect(submission.isSynchronous).toBe(false);
    expect(submission.state).toBe("running");

    const status = await adapter.getStatus(submission.adapterRunId);
    expect(status.state).toBe("running");
    expect(status.metadata?.stdoutPath).toBeTruthy();
  });

  it("defers live async scaffold adapters to adapter-poll", () => {
    const integration = resolveIntegrationConfiguration({
      ACP_CLAUDE_CODE_CLI_COMMAND: "claude"
    });

    expect(
      shouldDeferForAsyncAdapterCompletion({
        adapterId: "claude-code",
        integration,
        status: { state: "running" },
        isRerun: false
      })
    ).toBe(true);
  });

  it("does not defer synchronous scaffold runs when async is disabled", () => {
    const integration = resolveIntegrationConfiguration({
      ACP_CLAUDE_CODE_CLI_COMMAND: "claude",
      ACP_SCAFFOLD_CLI_ASYNC: "false"
    });

    expect(
      shouldDeferForAsyncAdapterCompletion({
        adapterId: "claude-code",
        integration,
        status: { state: "running" },
        isRerun: false
      })
    ).toBe(false);
  });
});

describe("A16 GitHub check aggregation", () => {
  const basePolicy = {
    id: "default-review-policy",
    review: {
      requireStructuredVerdict: true,
      minEvidenceLevel: "partial" as const,
      allowApproveWithNotes: true,
      autoApproveMaxSeverity: "low" as const,
      blockOnSeverities: ["high", "critical"],
      blockOnVerdicts: ["reject"]
    },
    actions: {}
  };

  it("merges multiple check runs by name", () => {
    let metadata = mergeGitHubCheckRunIntoMetadata({}, { name: "ci", conclusion: "success" });
    metadata = mergeGitHubCheckRunIntoMetadata(metadata, { name: "lint", conclusion: "success" });
    metadata = mergeGitHubCheckRunIntoMetadata(metadata, { name: "ci", conclusion: "failure" });

    expect(collectGitHubCheckRuns(metadata)).toEqual([
      { name: "ci", conclusion: "failure" },
      { name: "lint", conclusion: "success" }
    ]);
    expect(metadata.githubCheckRun).toEqual({ name: "ci", conclusion: "failure" });
  });

  it("reads check_suite check_runs from webhook payload", () => {
    const checks = readCheckSuiteCheckRuns({
      check_suite: {
        check_runs: [
          { name: "ci", conclusion: "success" },
          { name: "lint", conclusion: "failure" }
        ]
      }
    });

    expect(checks).toHaveLength(2);
    expect(checks[1]?.name).toBe("lint");
  });

  it("stores aggregated githubCheckRuns on projection updates", () => {
    const now = new Date().toISOString();
    const baseProjection = {
      run: {
        id: "run-1",
        taskId: "task-1",
        adapterId: "copilot-pr",
        state: "running" as const,
        currentAttempt: 0,
        createdAt: now,
        updatedAt: now,
        metadata: {
          githubCheckRun: { name: "ci", conclusion: "success" },
          githubCheckRuns: [{ name: "ci", conclusion: "success" }]
        }
      },
      adapterRunId: "adapter-1",
      evidenceBundleId: "",
      evidenceLevel: "minimal" as const,
      nextAction: "retry" as const,
      workerSummary: "waiting",
      events: [],
      updatedAt: now
    };

    const result = applyGitHubWebhookToProjection({
      projection: baseProjection,
      eventType: "check_run",
      action: "completed",
      payload: {
        check_run: {
          name: "lint",
          status: "completed",
          conclusion: "failure"
        }
      }
    });

    expect(result.projection.run.metadata?.githubCheckRuns).toEqual([
      { name: "ci", conclusion: "success" },
      { name: "lint", status: "completed", conclusion: "failure" }
    ]);
  });

  it("blocks when any aggregated check failed", () => {
    const result = evaluateGitHubCheckGate(
      {
        id: "run-1",
        taskId: "task-1",
        adapterId: "copilot-pr",
        state: "running",
        currentAttempt: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        metadata: {
          githubCheckRuns: [
            { name: "ci", conclusion: "success" },
            { name: "lint", conclusion: "failure" }
          ]
        }
      },
      {
        ...basePolicy,
        validation: { requireChecksSummary: true, blockOnFailedGitHubChecks: true }
      }
    );

    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("lint");
  });
});
