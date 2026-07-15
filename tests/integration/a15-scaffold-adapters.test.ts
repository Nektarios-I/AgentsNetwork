import { describe, expect, it } from "vitest";
import { ScaffoldCliAdapter } from "../../packages/adapter-sdk/src/scaffold-cli-adapter.ts";
import { resolveScaffoldAdaptersConfiguration } from "../../packages/config-loader/src/scaffold-adapter-config.ts";
import { evaluateGitHubCheckGate } from "../../packages/orchestrator/src/github-check-gate.ts";
import { claudeCodeManifest } from "../../packages/adapter-claude-code/src/manifest.ts";

describe("A15 scaffold CLI adapters", () => {
  it("defaults scaffold adapters to stub without CLI command env", () => {
    const config = resolveScaffoldAdaptersConfiguration({});
    expect(config.claudeCode.mode).toBe("stub");
    expect(config.geminiCli.mode).toBe("stub");
    expect(config.continue.mode).toBe("stub");
    expect(config.aider.mode).toBe("stub");
  });

  it("enables live mode when CLI command env is set", () => {
    const config = resolveScaffoldAdaptersConfiguration({
      ACP_CLAUDE_CODE_CLI_COMMAND: "claude",
      ACP_SCAFFOLD_WORKSPACE_ROOT: "C:\\repo"
    });

    expect(config.claudeCode.mode).toBe("live");
    expect(config.claudeCode.command).toBe("claude");
    expect(config.claudeCode.workspaceRoot).toBe("C:\\repo");
  });

  it("completes stub scaffold runs synchronously", async () => {
    const adapter = new ScaffoldCliAdapter({
      adapterId: "claude-code",
      mode: "stub",
      manifest: claudeCodeManifest,
      buildArgs: () => []
    });

    const submission = await adapter.submitTask({
      taskId: "task-1",
      runId: "run-1",
      adapterId: "claude-code",
      repository: { owner: "local", name: "dev" },
      workingDirectory: process.cwd(),
      environment: { objective: "test objective" },
      evidenceRequirements: []
    });

    expect(submission.isSynchronous).toBe(true);
    const status = await adapter.getStatus(submission.adapterRunId);
    expect(status.state).toBe("completed");
    expect(await adapter.collectReferences(submission.adapterRunId)).toContain(
      `claude-code:stub:${submission.adapterRunId}`
    );
  });
});

describe("A15 GitHub check gate", () => {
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

  it("blocks when checks summary is required but missing", () => {
    const result = evaluateGitHubCheckGate(
      {
        id: "run-1",
        taskId: "task-1",
        adapterId: "copilot-pr",
        state: "running",
        currentAttempt: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        metadata: {}
      },
      {
        ...basePolicy,
        validation: { requireChecksSummary: true, blockOnFailedGitHubChecks: true }
      }
    );

    expect(result.allowed).toBe(false);
  });

  it("blocks failed GitHub check conclusions", () => {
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
          githubCheckRun: {
            name: "ci",
            conclusion: "failure"
          }
        }
      },
      {
        ...basePolicy,
        validation: { requireChecksSummary: true, blockOnFailedGitHubChecks: true }
      }
    );

    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("failure");
  });
});
