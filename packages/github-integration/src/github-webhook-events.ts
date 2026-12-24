export interface NormalizedGitHubWebhookEvent {
  deliveryId?: string;
  eventType: string;
  action?: string;
  repository?: {
    owner: string;
    name: string;
  };
  runId?: string;
  pullRequestNumbers: number[];
  payload: Record<string, unknown>;
}

function readRepository(payload: Record<string, unknown>): NormalizedGitHubWebhookEvent["repository"] {
  const repository = payload.repository as Record<string, unknown> | undefined;
  if (!repository) {
    return undefined;
  }

  const owner = (repository.owner as Record<string, unknown> | undefined)?.login;
  const name = repository.name;

  if (typeof owner !== "string" || typeof name !== "string") {
    return undefined;
  }

  return { owner, name };
}

function readRunId(payload: Record<string, unknown>): string | undefined {
  const issue = payload.issue as Record<string, unknown> | undefined;
  const pullRequest = payload.pull_request as Record<string, unknown> | undefined;
  const body = issue?.body ?? pullRequest?.body;

  if (typeof body !== "string") {
    return undefined;
  }

  const match = body.match(/Run ID:\s*(run-[A-Za-z0-9-]+)/i);
  return match?.[1];
}

/** Check events have no body to search; they only name the pull requests they ran for. */
function readPullRequestNumbers(payload: Record<string, unknown>): number[] {
  const sources = [payload.check_run, payload.check_suite] as Array<Record<string, unknown> | undefined>;
  const listed = sources.flatMap((source) => (Array.isArray(source?.pull_requests) ? source.pull_requests : []));
  const direct = payload.pull_request as { number?: unknown } | undefined;

  return [direct, ...(listed as Array<{ number?: unknown }>)]
    .map((entry) => entry?.number)
    .filter((number): number is number => typeof number === "number");
}

/** Read "https://github.com/owner/repo/pull/12" from adapter references. */
export function parsePullRequestUrl(value: string): { owner: string; repo: string; number: number } | undefined {
  const match = value.match(/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/i);
  return match ? { owner: match[1], repo: match[2], number: Number.parseInt(match[3], 10) } : undefined;
}

export function normalizeGitHubWebhookEvent(
  eventType: string,
  payload: Record<string, unknown>,
  deliveryId?: string
): NormalizedGitHubWebhookEvent {
  const action = typeof payload.action === "string" ? payload.action : undefined;

  return {
    deliveryId,
    eventType,
    action,
    repository: readRepository(payload),
    runId: readRunId(payload),
    pullRequestNumbers: readPullRequestNumbers(payload),
    payload
  };
}
