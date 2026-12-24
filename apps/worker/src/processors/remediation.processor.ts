import type { Job } from "bullmq";
import type { Redis as RedisClient } from "ioredis";
import { is_run_ended, type Event } from "@acp/contracts";
import type { RemediationJobData, RunTaskJobData } from "@acp/worker-queues";
import { createRemediationQueue, createRunTaskQueue } from "@acp/worker-queues";
import type { AdapterRunRecordStore, RunProjectionStore } from "@acp/persistence";
import type { StructuredLogger } from "@acp/observability";
import { createConsoleLogger } from "@acp/observability";
import { resolveIntegrationConfiguration } from "@acp/config-loader";
import { resolveWorkerAdapter } from "../adapters/resolve-adapter.ts";
import { buildFollowupContextFromProjection } from "../integration/followup-context.ts";
import { fail_run, stop_worker } from "../integration/run-control.ts";
import { is_paid_worker, resolveRunWorkspace } from "../integration/run-evidence.ts";
import { DailyLimitError, note_daily_limit, pay_for_worker_call, type WorkerCall } from "../integration/spend-guard.ts";

interface FixRequest {
  attempt: number;
  sent: boolean;
}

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

  const nextAttempt = attempt + 1;
  const queue_next_cycle = async (): Promise<void> => {
    // The run's state, not a job id, makes sure that the next cycle runs once.
    await createRunTaskQueue(redis).add("run-task", { runId, taskId, task } satisfies RunTaskJobData);
  };

  const dispatched = projection.run.metadata.fix_request as FixRequest | undefined;
  if (projection.run.state === "running" && dispatched?.attempt === nextAttempt) {
    // This job was delivered before.
    if (dispatched.sent) {
      await queue_next_cycle();
      return { runId, status: "remediation_already_sent" };
    }
    await fail_run(
      runProjectionStore,
      runId,
      "ACP stopped while it sent the fix request, so the worker may or may not have received it. " +
        "Resume the run to test and review what is there now."
    );
    return { runId, status: "remediation_unknown" };
  }

  if (projection.run.state !== "remediation_requested" || projection.run.currentAttempt !== attempt) {
    log.info("remediation job is obsolete", { state: projection.run.state, attempt });
    return { runId, status: "remediation_obsolete" };
  }

  const { adapter, manifest } = await resolveWorkerAdapter(task.workerAdapterId, integration, {
    adapterRunRecordStore
  });
  const followupContext = buildFollowupContextFromProjection(projection, task);
  const occurredAt = new Date().toISOString();
  const followupTarget = followupContext?.github?.prNumber
    ? `pr:${followupContext.github.prNumber}`
    : followupContext?.github?.issueNumber
      ? `issue:${followupContext.github.issueNumber}`
      : "adapter-record";

  log.info("processing remediation job", { adapterRunId, attempt, prNumber: followupContext?.github?.prNumber });

  let worker_call: WorkerCall | undefined;
  if (is_paid_worker(resolveRunWorkspace(manifest.id, integration))) {
    try {
      worker_call = await pay_for_worker_call(redis, integration, projection.run, nextAttempt);
    } catch (error) {
      if (!(error instanceof DailyLimitError)) {
        throw error;
      }
      await note_daily_limit(runProjectionStore, runId, error);
      await createRemediationQueue(redis).add("remediation", job.data, { delay: error.delay_ms });
      log.warn("fix request postponed", { reason: error.message });
      return { runId, status: "daily_limit" };
    }
  }

  // Saved before sending, so that a repeated job cannot send the same request again.
  const started = await runProjectionStore.update(runId, (current) => {
    if (current.run.state !== "remediation_requested" || current.run.currentAttempt !== attempt) {
      return undefined;
    }
    // The previous attempt's result must not be taken for the new one's.
    const { adapterPoll: _poll, adapterStatusResult: _status, ...metadata } = current.run.metadata;
    return {
      ...current,
      run: {
        ...current.run,
        state: "running",
        currentAttempt: nextAttempt,
        updatedAt: occurredAt,
        metadata: {
          ...metadata,
          worker_call,
          deadline_at: metadata.deadline_at ?? new Date(Date.now() + integration.limits.runTimeMs).toISOString(),
          fix_request: { attempt: nextAttempt, sent: false } satisfies FixRequest,
          lastRemediation: {
            attempt: nextAttempt,
            adapterRunId,
            instructionsPreview: instructions.slice(0, 200),
            at: occurredAt,
            followupTarget
          }
        }
      },
      nextAction: "retry",
      workerSummary: `Remediation cycle ${nextAttempt} dispatched to adapter ${task.workerAdapterId}.`,
      updatedAt: occurredAt
    };
  });
  if (!started) {
    return { runId, status: "remediation_obsolete" };
  }

  try {
    await adapter.sendFollowup(adapterRunId, instructions, followupContext);
  } catch (error) {
    await fail_run(
      runProjectionStore,
      runId,
      `The fix request could not be sent: ${error instanceof Error ? error.message : String(error)}`
    );
    throw error;
  }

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
      followupTarget
    }
  };
  const sent = await runProjectionStore.update(runId, (current) => ({
    ...current,
    run: {
      ...current.run,
      metadata: {
        ...current.run.metadata,
        fix_request: { attempt: nextAttempt, sent: true } satisfies FixRequest
      }
    },
    events: [...current.events, remediationEvent]
  }));

  if (sent && is_run_ended(sent.run.state)) {
    // Cancelled while the request was sent: the new work must be stopped as well.
    await stop_worker(runProjectionStore, adapter, runId, { again: true });
    return { runId, status: "run_ended" };
  }

  await queue_next_cycle();
  log.info("remediation follow-up queued next run-task", { nextAttempt });

  return { runId, status: "remediation_dispatched" };
}
