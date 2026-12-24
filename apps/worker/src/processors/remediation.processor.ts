import type { Job } from "bullmq";
import type { Redis as RedisClient } from "ioredis";
import type { Event } from "@acp/contracts";
import type { RemediationJobData, RunTaskJobData } from "@acp/worker-queues";
import { createRunTaskQueue } from "@acp/worker-queues";
import type { AdapterRunRecordStore, RunProjectionStore } from "@acp/persistence";
import type { StructuredLogger } from "@acp/observability";
import { createConsoleLogger } from "@acp/observability";
import { resolveIntegrationConfiguration } from "@acp/config-loader";
import { resolveWorkerAdapter } from "../adapters/resolve-adapter.ts";
import { buildFollowupContextFromProjection } from "../integration/followup-context.ts";

export async function processRemediationTask(
  job: Job<RemediationJobData>,
  runProjectionStore: RunProjectionStore,
  adapterRunRecordStore: AdapterRunRecordStore,
  redis: RedisClient,
  logger?: StructuredLogger
): Promise<{ runId: string; status: string }> {
  const log =
    logger ??
    createConsoleLogger({
      service: "worker",
      component: "remediation-processor",
      jobId: job.id,
      runId: job.data.runId
    });

  const { runId, taskId, task, adapterRunId, instructions, attempt } = job.data;
  const integration = resolveIntegrationConfiguration();
  const projection = await runProjectionStore.findByRunId(runId);

  if (!projection) {
    throw new Error(`Remediation job received for run ${runId} without a projection.`);
  }

  const { adapter } = await resolveWorkerAdapter(task.workerAdapterId, integration, {
    adapterRunRecordStore
  });
  const followupContext = buildFollowupContextFromProjection(projection, task);

  log.info("processing remediation job", { adapterRunId, attempt, prNumber: followupContext?.github?.prNumber });

  await adapter.sendFollowup(adapterRunId, instructions, followupContext);

  const nextAttempt = attempt + 1;
  const occurredAt = new Date().toISOString();

  const remediationEvent: Event = {
    id: `event-${runId}-remediation-followup-${nextAttempt}`,
    runId,
    taskId,
    type: "remediation_followup_sent",
    occurredAt,
    source: "worker",
    payload: {
      adapterRunId,
      attempt: nextAttempt,
      instructionsPreview: instructions.slice(0, 200),
      followupTarget: followupContext?.github?.prNumber
        ? `pr:${followupContext.github.prNumber}`
        : followupContext?.github?.issueNumber
          ? `issue:${followupContext.github.issueNumber}`
          : "adapter-record"
    }
  };

  // The previous attempt's result must not be taken for the new one's.
  const { adapterPoll: _poll, adapterStatusResult: _status, ...metadata } = projection.run.metadata;

  const updatedRun = {
    ...projection.run,
    state: "running" as const,
    currentAttempt: nextAttempt,
    updatedAt: occurredAt,
    metadata: {
      ...metadata,
      lastRemediation: {
        attempt: nextAttempt,
        adapterRunId,
        instructionsPreview: instructions.slice(0, 200),
        at: occurredAt,
        followupTarget: remediationEvent.payload.followupTarget
      }
    }
  };

  await runProjectionStore.save({
    ...projection,
    run: updatedRun,
    events: [...projection.events, remediationEvent],
    nextAction: "retry",
    workerSummary: `Remediation cycle ${nextAttempt} dispatched to adapter ${task.workerAdapterId}.`,
    updatedAt: occurredAt
  });

  const runTaskQueue = createRunTaskQueue(redis);
  const jobData: RunTaskJobData = { runId, taskId, task };
  await runTaskQueue.add("run-task", jobData, { jobId: `run-task-${runId}-attempt-${nextAttempt}` });

  log.info("remediation follow-up queued next run-task", { nextAttempt });

  return { runId, status: "remediation_dispatched" };
}
