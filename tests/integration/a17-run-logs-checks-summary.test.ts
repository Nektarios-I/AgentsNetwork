import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  readRunLogTail,
  resolveRunLogSources
} from "../../apps/control-plane/src/lib/run-log-tail.ts";
import {
  mergeGitHubCheckRunIntoMetadata,
  summarizeGitHubCheckRuns
} from "../../packages/github-integration/src/github-check-runs.ts";
import { evaluateGitHubCheckGate } from "../../packages/orchestrator/src/github-check-gate.ts";

describe("A17 run log tail", () => {
  it("resolves stdout and stderr paths from adapter submission metadata", () => {
    const sources = resolveRunLogSources({
      adapterSubmissionResult: {
        metadata: {
          stdoutPath: "C:\\repo\\.acp\\artifacts\\claude-code\\run.stdout.txt",
          stderrPath: "C:\\repo\\.acp\\artifacts\\claude-code\\run.stderr.txt"
        }
      }
    });

    expect(sources.stdout).toContain("run.stdout.txt");
    expect(sources.stderr).toContain("run.stderr.txt");
  });

  it("tails log content from a byte offset", async () => {
    const dir = join(process.cwd(), ".acp", "test-artifacts", "a17");
    await mkdir(dir, { recursive: true });
    const path = join(dir, "sample.stdout.txt");
    await writeFile(path, "alpha\nbeta\n", "utf8");

    const first = await readRunLogTail({ path, stream: "stdout", offset: 0 });
    expect(first.content).toBe("alpha\nbeta\n");
    expect(first.nextOffset).toBe(first.size);

    const second = await readRunLogTail({ path, stream: "stdout", offset: first.nextOffset });
    expect(second.content).toBe("");
    expect(second.eof).toBe(true);
  });
});

describe("A17 GitHub checks rollup", () => {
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

  it("summarizes pending, passing, and failing check sets", () => {
    const pending = summarizeGitHubCheckRuns([
      { name: "ci", status: "in_progress" },
      { name: "lint", status: "completed", conclusion: "success" }
    ]);
    expect(pending.status).toBe("pending");
    expect(pending.pendingChecks).toEqual(["ci"]);

    const passing = summarizeGitHubCheckRuns([
      { name: "ci", status: "completed", conclusion: "success" },
      { name: "lint", status: "completed", conclusion: "success" }
    ]);
    expect(passing.status).toBe("passing");

    const failing = summarizeGitHubCheckRuns([
      { name: "ci", status: "completed", conclusion: "success" },
      { name: "lint", status: "completed", conclusion: "failure" }
    ]);
    expect(failing.status).toBe("failing");
    expect(failing.failedChecks).toEqual(["lint"]);
  });

  it("stores githubChecksSummary when merging check runs", () => {
    const metadata = mergeGitHubCheckRunIntoMetadata({}, {
      name: "ci",
      status: "completed",
      conclusion: "success"
    });

    expect(metadata.githubChecksSummary).toMatchObject({
      total: 1,
      status: "passing"
    });
  });

  it("blocks approval while checks are still pending", () => {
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
            { name: "ci", status: "in_progress" },
            { name: "lint", status: "completed", conclusion: "success" }
          ],
          githubChecksSummary: summarizeGitHubCheckRuns([
            { name: "ci", status: "in_progress" },
            { name: "lint", status: "completed", conclusion: "success" }
          ])
        }
      },
      {
        ...basePolicy,
        validation: { requireChecksSummary: true, blockOnFailedGitHubChecks: true }
      }
    );

    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("pending");
  });
});
