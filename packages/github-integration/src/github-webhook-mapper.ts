import type { EventType } from "@acp/contracts";

export function mapGitHubWebhookToEventType(eventType: string, action?: string): EventType {
  if (eventType === "pull_request") {
    if (action === "closed") {
      return "run_collecting_evidence";
    }

    if (action === "opened" || action === "synchronize" || action === "ready_for_review") {
      return "run_started";
    }
  }

  if (eventType === "issues") {
    return "run_waiting_for_external_event";
  }

  if (eventType === "issue_comment" || eventType === "pull_request_review") {
    return "review_requested";
  }

  if (eventType === "check_run" || eventType === "check_suite") {
    return "run_collecting_evidence";
  }

  return "run_waiting_for_external_event";
}

export interface GitHubPullRequestSnapshot {
  number?: number;
  html_url?: string;
  state?: string;
  merged?: boolean;
}

export function readPullRequestSnapshot(payload: Record<string, unknown>): GitHubPullRequestSnapshot | undefined {
  const pullRequest = payload.pull_request as Record<string, unknown> | undefined;
  if (!pullRequest) {
    return undefined;
  }

  return {
    number: typeof pullRequest.number === "number" ? pullRequest.number : undefined,
    html_url: typeof pullRequest.html_url === "string" ? pullRequest.html_url : undefined,
    state: typeof pullRequest.state === "string" ? pullRequest.state : undefined,
    merged: typeof pullRequest.merged === "boolean" ? pullRequest.merged : undefined
  };
}

export interface GitHubCheckRunSnapshot {
  name?: string;
  status?: string;
  conclusion?: string;
  html_url?: string;
}

export function readCheckRunSnapshot(payload: Record<string, unknown>): GitHubCheckRunSnapshot | undefined {
  const checkRun = payload.check_run as Record<string, unknown> | undefined;
  if (!checkRun) {
    return undefined;
  }

  return {
    name: typeof checkRun.name === "string" ? checkRun.name : undefined,
    status: typeof checkRun.status === "string" ? checkRun.status : undefined,
    conclusion: typeof checkRun.conclusion === "string" ? checkRun.conclusion : undefined,
    html_url: typeof checkRun.html_url === "string" ? checkRun.html_url : undefined
  };
}
