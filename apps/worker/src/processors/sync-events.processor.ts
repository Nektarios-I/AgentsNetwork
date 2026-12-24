import type { Job } from "bullmq";
import type { Redis as RedisClient } from "ioredis";
import { applyCursorWebhookToProjection, type NormalizedCursorWebhookEvent } from "@acp/adapter-cursor-agent";
import { applyGitHubWebhookToProjection } from "@acp/github-integration";
import { loadPolicy } from "@acp/config-loader";
import { should_reevaluate_checks } from "@acp/orchestrator";
import type { AdapterRunRecordStore, RunProjectionStore } from "@acp/persistence";
import type { SyncEventsJobData, RunTaskJobData } from "@acp/worker-queues";
import { createRunTaskQueue } from "@acp/worker-queues";
import type { StructuredLogger } from "@acp/observability";
import { createConsoleLogger } from "@acp/observability";

export async function processSyncEventsTask(
  job: Job<SyncEventsJobData>,
  runProjectionStore: RunProjectionStore,
  adapterRunRecordStore: AdapterRunRecordStore,
  redis: RedisClient,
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
    action,
    deliveryId: job.data.deliveryId,
    replay: job.data.replay ?? false
  });

  const projection = await runProjectionStore.findByRunId(runId);
  if (!projection) {
    log.warn("webhook received for run without projection", { runId, source, eventType, action });
    return { runId, source, status: "orphan_webhook", eventType };
  }

  if (source === "cursor") {
    const webhook = payload as unknown as NormalizedCursorWebhookEvent;
    let shouldResumeRunTask = false;
    await runProjectionStore.update(runId, (current) => {
      const applied = applyCursorWebhookToProjection(current, webhook);
      shouldResumeRunTask = applied.shouldResumeRunTask;
      return applied.projection;
    });

    if (webhook.adapterRunId) {
      await adapterRunRecordStore.patch(webhook.adapterRunId, {
        adapterRunId: webhook.adapterRunId,
        runId,
        adapterId: "cursor-agent",
        state: webhook.status,
        ...(webhook.pullRequestUrl ? { issueUrl: webhook.pullRequestUrl } : {})
      });
    }

    if (shouldResumeRunTask && job.data.task) {
      const runTaskQueue = createRunTaskQueue(redis);
      await runTaskQueue.add(
        "run-task",
        {
          runId,
          taskId: projection.run.taskId,
          task: job.data.task
        } satisfies RunTaskJobData
      );
    } else if (shouldResumeRunTask) {
      log.warn("cursor webhook terminal but task snapshot missing; cannot resume run-task", { runId });
    }

    log.info("cursor webhook applied to run projection", {
      runId,
      status: webhook.status,
      shouldResumeRunTask
    });

    return { runId, source, status: "applied", eventType };
  }

  if (source !== "github") {
    return { runId, source, status: "ignored_unknown_source", eventType };
  }

  let work_was_merged = false;
  const updated =
    (await runProjectionStore.update(runId, (current) => {
      const next = applyGitHubWebhookToProjection({ projection: current, eventType, action, payload }).projection;
      work_was_merged = next.run.state === "collecting_evidence" && current.run.state !== "collecting_evidence";
      return { ...current, ...next };
    })) ?? projection;

  const pullRequestNumber = (updated.run.metadata as { githubPullRequest?: { number?: number } }).githubPullRequest?.number;
  if (pullRequestNumber && projection.adapterRunId) {
    await adapterRunRecordStore.patch(projection.adapterRunId, {
      adapterRunId: projection.adapterRunId,
      prNumber: pullRequestNumber
    });
  }

  const task = updated.task;
  if (task && work_was_merged) {
    await createRunTaskQueue(redis).add("run-task", { runId, taskId: task.id, task } satisfies RunTaskJobData);
    log.info("pull request was merged; run queued for evaluation", { runId });
  } else if (task && should_reevaluate_checks(updated.nextAction, updated.run, loadPolicy(task.policyProfile).policy)) {
    await createRunTaskQueue(redis).add(
      "run-task",
      { runId, taskId: task.id, task } satisfies RunTaskJobData,
      { jobId: `run-task-${runId}-checks-${job.data.deliveryId ?? job.id}` }
    );
    log.info("github checks are final; run queued for evaluation", { runId });
  }

  log.info("github webhook applied to run projection", {
    runId,
    eventType,
    action,
    pullRequestNumber,
    deliveryId: job.data.deliveryId,
    replay: job.data.replay ?? false
  });

  return { runId, source, status: "applied", eventType };
}
