export interface NormalizedGitHubWebhookEvent {
  deliveryId?: string;
  eventType: string;
  action?: string;
  repository?: {
    owner: string;
    name: string;
  };
  runId?: string;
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
  const body = issue?.body;

  if (typeof body !== "string") {
    return undefined;
  }

  const match = body.match(/Run ID:\s*(run-[A-Za-z0-9-]+)/i);
  return match?.[1];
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
    payload
  };
}
