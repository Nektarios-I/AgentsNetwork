import type { Job } from "bullmq";
import type { SyncEventsJobData } from "@acp/worker-queues";
import { applyGitHubWebhookToProjection } from "@acp/github-integration";
import type { RunProjectionStore } from "@acp/persistence";
import type { StructuredLogger } from "@acp/observability";
import { createConsoleLogger } from "@acp/observability";

export async function processSyncEventsTask(
  job: Job<SyncEventsJobData>,
  runProjectionStore: RunProjectionStore,
  logger?: StructuredLogger
): Promise<{ runId: string; source: string; status: string; eventType?: string }> {
  const log =
    logger ??
    createConsoleLogger({
      service: "worker",
      component: "sync-events-processor",
      jobId: job.id,
      runId: job.data.runId
    });

  const { runId, source, eventType, action, payload = {} } = job.data;

  log.info("sync-events job received", {
    runId,
    source,
    eventType,
    action
  });

  if (source !== "github") {
    return { runId, source, status: "ignored_unknown_source", eventType };
  }

  const projection = await runProjectionStore.findByRunId(runId);
  if (!projection) {
    log.warn("github webhook received for run without projection", { runId, eventType, action });
    return { runId, source, status: "orphan_webhook", eventType };
  }

  const { projection: updated } = applyGitHubWebhookToProjection({
    projection,
    eventType,
    action,
    payload
  });

  await runProjectionStore.save(updated);

  log.info("github webhook applied to run projection", {
    runId,
    eventType,
    action,
    pullRequestNumber: (updated.run.metadata as { githubPullRequest?: { number?: number } }).githubPullRequest?.number
  });

  return { runId, source, status: "applied", eventType };
}
