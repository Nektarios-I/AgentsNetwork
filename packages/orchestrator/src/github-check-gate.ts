import type { PolicyConfig, Run } from "@acp/contracts";
import type { NextAction } from "./next-action-resolver.ts";
import type { ReviewGateResult } from "./review-gate.ts";

export interface GitHubCheckGateResult extends ReviewGateResult {
  /** Checks can still arrive, so the run should wait rather than ask a human. */
  pending?: boolean;
}

const failingConclusions = new Set(["failure", "cancelled", "timed_out", "action_required"]);

interface GitHubCheckRunSnapshot {
  name?: string;
  status?: string;
  conclusion?: string;
  html_url?: string;
}

interface GitHubChecksSummary {
  total?: number;
  completed?: number;
  pending?: number;
  passing?: number;
  failing?: number;
  status?: "pending" | "passing" | "failing";
  failedChecks?: string[];
  pendingChecks?: string[];
}

function collectGitHubCheckRuns(metadata?: Record<string, unknown>): GitHubCheckRunSnapshot[] {
  const list = metadata?.githubCheckRuns;
  if (Array.isArray(list) && list.length > 0) {
    return list as GitHubCheckRunSnapshot[];
  }

  const single = metadata?.githubCheckRun;
  if (single && typeof single === "object") {
    return [single as GitHubCheckRunSnapshot];
  }

  return [];
}

function filterChecksByAllowlist(
  checks: GitHubCheckRunSnapshot[],
  requiredChecks: string[]
): GitHubCheckRunSnapshot[] {
  if (requiredChecks.length === 0) {
    return checks;
  }

  const byName = new Map(checks.map((check) => [check.name ?? "unknown", check]));

  return requiredChecks.map((name) => byName.get(name) ?? { name, status: "queued" });
}

function summarizeGitHubCheckRuns(checks: GitHubCheckRunSnapshot[]): GitHubChecksSummary {
  const failedChecks: string[] = [];
  const pendingChecks: string[] = [];
  let completed = 0;
  let passing = 0;
  let failing = 0;

  for (const check of checks) {
    const name = check.name ?? "unknown";
    const isCompleted = check.status === "completed" || Boolean(check.conclusion);

    if (!isCompleted) {
      pendingChecks.push(name);
      continue;
    }

    completed += 1;

    if (failingConclusions.has(check.conclusion ?? "")) {
      failing += 1;
      failedChecks.push(name);
    } else {
      passing += 1;
    }
  }

  let status: GitHubChecksSummary["status"] = "pending";
  if (checks.length > 0 && pendingChecks.length === 0) {
    status = failing > 0 ? "failing" : "passing";
  } else if (failing > 0) {
    status = "failing";
  }

  return {
    total: checks.length,
    completed,
    pending: pendingChecks.length,
    passing,
    failing,
    status,
    failedChecks,
    pendingChecks
  };
}

export function evaluateGitHubCheckGate(run: Run, policy: PolicyConfig): GitHubCheckGateResult {
  const validation = policy.validation;
  if (!validation?.requireChecksSummary && !validation?.blockOnFailedGitHubChecks) {
    return { allowed: true };
  }

  const requiredChecks = validation.requiredGitHubChecks ?? [];
  const checks = filterChecksByAllowlist(collectGitHubCheckRuns(run.metadata), requiredChecks);
  const summary = summarizeGitHubCheckRuns(checks);

  if (checks.length === 0) {
    if (validation?.requireChecksSummary) {
      return {
        allowed: false,
        pending: true,
        reason:
          requiredChecks.length > 0
            ? `Policy requires GitHub checks (${requiredChecks.join(", ")}) but none are recorded on the run.`
            : "Policy requires GitHub checks summary but none is recorded on the run."
      };
    }

    return { allowed: true };
  }

  if (validation?.requireChecksSummary && summary.status === "pending") {
    const pending = summary.pendingChecks?.join(", ") ?? "unknown";
    return {
      allowed: false,
      pending: true,
      reason: `GitHub checks still pending (${summary.pending ?? 0} of ${summary.total ?? checks.length}): ${pending}.`
    };
  }

  if (validation?.blockOnFailedGitHubChecks) {
    if (summary.status === "failing") {
      const failed = summary.failedChecks?.join(", ") ?? "unknown";
      return {
        allowed: false,
        reason: `GitHub checks failed: ${failed}.`
      };
    }

    for (const check of checks) {
      if (failingConclusions.has(check.conclusion ?? "")) {
        return {
          allowed: false,
          reason: `GitHub check "${check.name ?? "unknown"}" concluded with ${check.conclusion}.`
        };
      }
    }
  }

  return { allowed: true };
}

/** True when a run that waits for checks now has its final results. */
export function should_reevaluate_checks(next_action: NextAction, run: Run, policy: PolicyConfig): boolean {
  return next_action === "await_checks" && !evaluateGitHubCheckGate(run, policy).pending;
}
