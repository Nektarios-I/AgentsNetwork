import type { Job } from "bullmq";
import type { Event } from "@acp/contracts";
import type { RemediationJobData, RunTaskJobData } from "@acp/worker-queues";
import { createRunTaskQueue } from "@acp/worker-queues";
import type { RunProjectionStore } from "@acp/persistence";
import type { StructuredLogger } from "@acp/observability";
import { createConsoleLogger } from "@acp/observability";
import { resolveIntegrationConfiguration } from "@acp/config-loader";
import { resolveWorkerAdapter } from "../adapters/resolve-adapter.ts";

export async function processRemediationTask(
  job: Job<RemediationJobData>,
  runProjectionStore: RunProjectionStore,
  redis: { connection: unknown },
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
  const { adapter } = await resolveWorkerAdapter(task.workerAdapterId, integration);

  log.info("processing remediation job", { adapterRunId, attempt });

  await adapter.sendFollowup(adapterRunId, instructions);

  const projection = await runProjectionStore.findByRunId(runId);
  const nextAttempt = attempt + 1;
  const occurredAt = new Date().toISOString();

  const remediationEvent: Event = {
    id: `event-${runId}-remediation-${nextAttempt}`,
    runId,
    taskId,
    type: "remediation_requested",
    occurredAt,
    source: "worker",
    payload: {
      adapterRunId,
      attempt: nextAttempt,
      instructionsPreview: instructions.slice(0, 200)
    }
  };

  if (projection) {
    const updatedRun = {
      ...projection.run,
      state: "running" as const,
      currentAttempt: nextAttempt,
      updatedAt: occurredAt,
      metadata: {
        ...projection.run.metadata,
        lastRemediation: {
          attempt: nextAttempt,
          adapterRunId,
          instructionsPreview: instructions.slice(0, 200),
          at: occurredAt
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
  }

  const runTaskQueue = createRunTaskQueue(redis as never);
  const jobData: RunTaskJobData = { runId, taskId, task };
  await runTaskQueue.add("run-task", jobData, { jobId: `run-task-${runId}-attempt-${nextAttempt}` });

  log.info("remediation follow-up queued next run-task", { nextAttempt });

  return { runId, status: "remediation_dispatched" };
}
