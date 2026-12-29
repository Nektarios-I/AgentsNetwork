import type { Event, Run, RunState } from "@acp/contracts";
import type { RunProjection } from "@acp/persistence";
import { mapCursorWebhookStatusToAdapterState, type NormalizedCursorWebhookEvent } from "./cursor-webhook-events.ts";

export interface CursorWebhookProjectionResult {
  projection: RunProjection;
  event: Event;
  shouldResumeRunTask: boolean;
}

/** In every other state the run does not wait for Cursor, so a late event only gets recorded. */
const WAITING_FOR_CURSOR: ReadonlySet<RunState> = new Set(["queued", "submitted", "running", "waiting_for_external_event"]);

export function applyCursorWebhookToProjection(
  projection: RunProjection,
  webhook: NormalizedCursorWebhookEvent
): CursorWebhookProjectionResult {
  const occurredAt = new Date().toISOString();
  const adapterState = mapCursorWebhookStatusToAdapterState(webhook.status);
  const terminal = adapterState === "completed" || adapterState === "failed";

  const cursorEvent: Event = {
    id: `event-${projection.run.id}-cursor-webhook-${Date.now()}`,
    runId: projection.run.id,
    taskId: projection.run.taskId,
    type: terminal ? "run_collecting_evidence" : "run_waiting_for_external_event",
    occurredAt,
    source: "cursor",
    payload: {
      status: webhook.status,
      adapterRunId: webhook.adapterRunId,
      cursorAgentId: webhook.cursorAgentId,
      cursorRunId: webhook.cursorRunId,
      pullRequestUrl: webhook.pullRequestUrl
    }
  };

  if (!WAITING_FOR_CURSOR.has(projection.run.state) || projection.nextAction === "await_checks") {
    return {
      projection: { ...projection, events: [...projection.events, cursorEvent], updatedAt: occurredAt },
      event: cursorEvent,
      shouldResumeRunTask: false
    };
  }

  const runPatch: Partial<Run> = {
    updatedAt: occurredAt,
    metadata: {
      ...(projection.run.metadata ?? {}),
      cursorWebhook: {
        status: webhook.status,
        adapterRunId: webhook.adapterRunId,
        cursorAgentId: webhook.cursorAgentId,
        cursorRunId: webhook.cursorRunId,
        pullRequestUrl: webhook.pullRequestUrl,
        occurredAt
      },
      adapterStatusResult: {
        state: adapterState,
        summary: `Cursor webhook reported ${webhook.status}`
      },
      adapterPoll: terminal
        ? {
            pollAttempt: (projection.run.metadata?.adapterPoll as { pollAttempt?: number } | undefined)?.pollAttempt ?? 0,
            completedAt: occurredAt,
            terminalState: adapterState,
            source: "cursor-webhook"
          }
        : projection.run.metadata?.adapterPoll
    }
  };

  if (terminal) {
    runPatch.state = adapterState === "completed" ? "collecting_evidence" : "failed";
  } else {
    runPatch.state = "waiting_for_external_event";
  }

  return {
    projection: {
      ...projection,
      run: {
        ...projection.run,
        ...runPatch,
        metadata: runPatch.metadata ?? projection.run.metadata
      },
      adapterRunId: webhook.adapterRunId ?? projection.adapterRunId,
      events: [...projection.events, cursorEvent],
      nextAction: terminal ? "retry" : projection.nextAction,
      workerSummary: terminal
        ? `Cursor webhook marked adapter ${adapterState}; resuming run-task.`
        : `Cursor webhook update received (${webhook.status}).`,
      updatedAt: occurredAt
    },
    event: cursorEvent,
    shouldResumeRunTask: terminal
  };
}
