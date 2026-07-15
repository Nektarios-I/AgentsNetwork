import type { GitHubCheckRunSnapshot } from "./github-webhook-mapper.ts";

export type GitHubChecksSummaryStatus = "pending" | "passing" | "failing";

export interface GitHubChecksSummary {
  total: number;
  completed: number;
  pending: number;
  passing: number;
  failing: number;
  status: GitHubChecksSummaryStatus;
  failedChecks: string[];
  pendingChecks: string[];
}

const failingConclusions = new Set(["failure", "cancelled", "timed_out", "action_required"]);

function upsertCheckRun(
  runs: GitHubCheckRunSnapshot[],
  checkRun: GitHubCheckRunSnapshot
): GitHubCheckRunSnapshot[] {
  const name = checkRun.name ?? "unknown";
  const index = runs.findIndex((entry) => (entry.name ?? "unknown") === name);

  if (index >= 0) {
    const next = [...runs];
    next[index] = { ...runs[index], ...checkRun };
    return next;
  }

  return [...runs, checkRun];
}

export function collectGitHubCheckRuns(metadata?: Record<string, unknown>): GitHubCheckRunSnapshot[] {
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

export function filterChecksByAllowlist(
  checks: GitHubCheckRunSnapshot[],
  requiredChecks: string[]
): GitHubCheckRunSnapshot[] {
  if (requiredChecks.length === 0) {
    return checks;
  }

  const byName = new Map(checks.map((check) => [check.name ?? "unknown", check]));

  return requiredChecks.map(
    (name) => byName.get(name) ?? { name, status: "queued" }
  );
}

export function summarizeGitHubCheckRuns(checks: GitHubCheckRunSnapshot[]): GitHubChecksSummary {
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

  let status: GitHubChecksSummaryStatus = "pending";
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

export function mergeGitHubCheckRunIntoMetadata(
  metadata: Record<string, unknown> | undefined,
  checkRun: GitHubCheckRunSnapshot
): Record<string, unknown> {
  const existing = collectGitHubCheckRuns(metadata);
  const githubCheckRuns = upsertCheckRun(existing, checkRun);
  const githubChecksSummary = summarizeGitHubCheckRuns(githubCheckRuns);

  return {
    ...(metadata ?? {}),
    githubCheckRun: checkRun,
    githubCheckRuns,
    githubChecksSummary
  };
}

export function readCheckSuiteCheckRuns(payload: Record<string, unknown>): GitHubCheckRunSnapshot[] {
  const checkSuite = payload.check_suite as Record<string, unknown> | undefined;
  if (!checkSuite) {
    return [];
  }

  const checkRuns = checkSuite.check_runs as Array<Record<string, unknown>> | undefined;
  if (!Array.isArray(checkRuns)) {
    return [];
  }

  return checkRuns
    .map((checkRun) => ({
      name: typeof checkRun.name === "string" ? checkRun.name : undefined,
      status: typeof checkRun.status === "string" ? checkRun.status : undefined,
      conclusion: typeof checkRun.conclusion === "string" ? checkRun.conclusion : undefined,
      html_url: typeof checkRun.html_url === "string" ? checkRun.html_url : undefined
    }))
    .filter((checkRun) => Boolean(checkRun.name));
}
