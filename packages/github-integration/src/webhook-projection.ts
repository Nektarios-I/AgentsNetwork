import type { Event, EvidenceLevel, NextAction, Run, RunState } from "@acp/contracts";
import {
  mergeGitHubCheckRunIntoMetadata,
  readCheckSuiteCheckRuns
} from "./github-check-runs.ts";
import { mapGitHubWebhookToEventType, readCheckRunSnapshot, readPullRequestSnapshot } from "./github-webhook-mapper.ts";

export interface WebhookRunProjection {
  run: Run;
  adapterRunId: string;
  evidenceBundleId: string;
  evidenceLevel: EvidenceLevel;
  nextAction: NextAction;
  workerSummary: string;
  events: Event[];
  updatedAt: string;
}

export interface GitHubWebhookProjectionInput {
  projection: WebhookRunProjection;
  eventType?: string;
  action?: string;
  payload?: Record<string, unknown>;
}

export interface GitHubWebhookProjectionResult {
  projection: WebhookRunProjection;
  event: Event;
}

/** Pull request events say something about the worker only while the run waits for it. */
const WORKER_ACTIVE_STATES: ReadonlySet<RunState> = new Set(["queued", "submitted", "running", "waiting_for_external_event"]);

export function applyGitHubWebhookToProjection(input: GitHubWebhookProjectionInput): GitHubWebhookProjectionResult {
  const { projection, eventType, action, payload = {} } = input;
  const mappedType = mapGitHubWebhookToEventType(eventType ?? "unknown", action);
  const pullRequest = readPullRequestSnapshot(payload);
  const checkRun = readCheckRunSnapshot(payload);
  const occurredAt = new Date().toISOString();

  const githubEvent: Event = {
    id: `event-${projection.run.id}-github-${eventType ?? "event"}-${Date.now()}`,
    runId: projection.run.id,
    taskId: projection.run.taskId,
    type: mappedType,
    occurredAt,
    source: "github",
    payload: {
      eventType,
      action,
      pullRequest,
      delivery: payload
    }
  };

  let metadataPatch: Record<string, unknown> = {
    ...(projection.run.metadata ?? {}),
    lastGitHubWebhook: {
      eventType,
      action,
      occurredAt
    }
  };

  if (pullRequest?.number) {
    metadataPatch.githubPullRequest = pullRequest;
  }

  if (checkRun) {
    metadataPatch = mergeGitHubCheckRunIntoMetadata(metadataPatch, checkRun);
  }

  for (const suiteCheck of readCheckSuiteCheckRuns(payload)) {
    metadataPatch = mergeGitHubCheckRunIntoMetadata(metadataPatch, suiteCheck);
  }

  const runPatch: Partial<Run> = {
    metadata: metadataPatch,
    updatedAt: occurredAt
  };

  const worker_active = WORKER_ACTIVE_STATES.has(projection.run.state) && projection.nextAction !== "await_checks";

  if (worker_active && eventType === "pull_request" && action === "opened") {
    runPatch.state = "running";
  }

  if (worker_active && eventType === "pull_request" && action === "closed" && pullRequest?.merged) {
    runPatch.state = "collecting_evidence";
  }

  return {
    projection: {
      ...projection,
      run: {
        ...projection.run,
        ...runPatch,
        metadata: runPatch.metadata ?? projection.run.metadata
      },
      events: [...projection.events, githubEvent],
      updatedAt: occurredAt
    },
    event: githubEvent
  };
}
