import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  mergeRunLogOffsets,
  readRunLogTail,
  resolveRunLogOffsets
} from "../../apps/control-plane/src/lib/run-log-tail.ts";
import {
  filterChecksByAllowlist,
  summarizeGitHubCheckRuns
} from "../../packages/github-integration/src/github-check-runs.ts";
import { resolvePolicyConfig } from "../../packages/config-loader/src/policy-config.ts";
import { evaluateGitHubCheckGate } from "../../packages/orchestrator/src/github-check-gate.ts";

describe("A18 persisted log offsets", () => {
  it("merges adapterLogTail offsets into run metadata", () => {
    const metadata = mergeRunLogOffsets(
      { adapterSubmissionResult: { metadata: { stdoutPath: "/tmp/out.txt" } } },
      { stdout: 42, stderr: 7 }
    );

    expect(resolveRunLogOffsets(metadata)).toEqual({
      stdout: 42,
      stderr: 7,
      updatedAt: expect.any(String)
    });
  });

  it("tails logs from a stored offset", async () => {
    const dir = join(process.cwd(), ".acp", "test-artifacts", "a18");
    await mkdir(dir, { recursive: true });
    const path = join(dir, "resume.stdout.txt");
    await writeFile(path, "first\nsecond\n", "utf8");

    const first = await readRunLogTail({ path, stream: "stdout", offset: 0 });
    const second = await readRunLogTail({
      path,
      stream: "stdout",
      offset: first.nextOffset
    });

    expect(first.content).toBe("first\nsecond\n");
    expect(second.content).toBe("");
    expect(second.eof).toBe(true);
  });
});

describe("A18 required GitHub check allowlist", () => {
  const basePolicy = {
    id: "strict-review-policy",
    review: {
      requireStructuredVerdict: true,
      minEvidenceLevel: "strong" as const,
      allowApproveWithNotes: false,
      autoApproveMaxSeverity: "none" as const,
      blockOnSeverities: ["medium", "high", "critical"],
      blockOnVerdicts: ["reject"]
    },
    actions: {}
  };

  it("loads requiredGitHubChecks from strict-review-policy", () => {
    const policy = resolvePolicyConfig("strict-review-policy");
    expect(policy.validation?.requiredGitHubChecks).toEqual(["ci", "lint"]);
  });

  it("treats missing allowlisted checks as pending", () => {
    const filtered = filterChecksByAllowlist(
      [{ name: "ci", status: "completed", conclusion: "success" }],
      ["ci", "lint"]
    );

    const summary = summarizeGitHubCheckRuns(filtered);
    expect(summary.status).toBe("pending");
    expect(summary.pendingChecks).toEqual(["lint"]);
  });

  it("blocks approval until all required checks pass", () => {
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
            { name: "ci", status: "completed", conclusion: "success" },
            { name: "docs", status: "completed", conclusion: "success" }
          ]
        }
      },
      {
        ...basePolicy,
        validation: {
          requireChecksSummary: true,
          blockOnFailedGitHubChecks: true,
          requiredGitHubChecks: ["ci", "lint"]
        }
      }
    );

    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("lint");
  });

  it("allows approval when only required checks are green", () => {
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
            { name: "ci", status: "completed", conclusion: "success" },
            { name: "lint", status: "completed", conclusion: "success" },
            { name: "optional-scan", status: "completed", conclusion: "failure" }
          ]
        }
      },
      {
        ...basePolicy,
        validation: {
          requireChecksSummary: true,
          blockOnFailedGitHubChecks: true,
          requiredGitHubChecks: ["ci", "lint"]
        }
      }
    );

    expect(result.allowed).toBe(true);
  });
});
