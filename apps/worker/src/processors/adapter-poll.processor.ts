import type { Job } from "bullmq";
import type { Redis as RedisClient } from "ioredis";
import type { Event } from "@acp/contracts";
import type { AdapterPollJobData, RunTaskJobData } from "@acp/worker-queues";
import { createAdapterPollQueue, createRunTaskQueue } from "@acp/worker-queues";
import type { AdapterRunRecordStore, RunProjectionStore } from "@acp/persistence";
import type { StructuredLogger } from "@acp/observability";
import { createConsoleLogger, getProcessMetrics, ACP_METRICS } from "@acp/observability";
import { resolveIntegrationConfiguration } from "@acp/config-loader";
import { resolveWorkerAdapter } from "../adapters/resolve-adapter.ts";
import { isTerminalAdapterStatus } from "../integration/async-adapter.ts";

function resolvePollDelayMs(attempt: number): number {
  const base = Number.parseInt(process.env.ACP_ADAPTER_POLL_INTERVAL_MS ?? "5000", 10);
  const cappedAttempt = Math.min(attempt, 6);
  return base * Math.max(1, cappedAttempt);
}

function resolveMaxPollAttempts(): number {
  return Number.parseInt(process.env.ACP_ADAPTER_POLL_MAX_ATTEMPTS ?? "120", 10);
}

export async function processAdapterPoll(
  job: Job<AdapterPollJobData>,
  runProjectionStore: RunProjectionStore,
  adapterRunRecordStore: AdapterRunRecordStore,
  redis: RedisClient,
  logger?: StructuredLogger
): Promise<{ runId: string; status: string }> {
  const log =
    logger ??
    createConsoleLogger({
      service: "worker",
      component: "adapter-poll-processor",
      jobId: job.id,
      runId: job.data.runId
    });

  const { runId, taskId, task, adapterRunId, adapterId, pollAttempt } = job.data;
  const integration = resolveIntegrationConfiguration();
  const projection = await runProjectionStore.findByRunId(runId);

  if (!projection) {
    throw new Error(`Adapter poll received for run ${runId} without a projection.`);
  }

  const completedAt = (projection.run.metadata?.adapterPoll as { completedAt?: string } | undefined)?.completedAt;
  if (completedAt) {
    log.info("adapter poll skipped; completion already recorded", { adapterRunId, completedAt });
    return { runId, status: "adapter_poll_already_completed" };
  }

  const { adapter } = await resolveWorkerAdapter(adapterId, integration, { adapterRunRecordStore });
  const status = await adapter.getStatus(adapterRunId);
  const occurredAt = new Date().toISOString();

  log.info("adapter poll snapshot", {
    adapterRunId,
    adapterId,
    pollAttempt,
    state: status.state
  });

  const pollEvent: Event = {
    id: `event-${runId}-adapter-poll-a${projection.run.currentAttempt}-${pollAttempt}`,
    runId,
    taskId,
    type: "run_waiting_for_external_event",
    occurredAt,
    source: "worker",
    payload: {
      adapterRunId,
      adapterId,
      pollAttempt,
      adapterState: status.state,
      summary: status.summary
    }
  };

  const attempt = projection.run.currentAttempt;

  if (isTerminalAdapterStatus(status.state)) {
    const succeeded = status.state === "completed";
    const updatedRun = {
      ...projection.run,
      state: succeeded ? ("collecting_evidence" as const) : ("failed" as const),
      updatedAt: occurredAt,
      metadata: {
        ...projection.run.metadata,
        adapterStatusResult: status,
        adapterPoll: {
          pollAttempt,
          completedAt: occurredAt,
          terminalState: status.state
        }
      }
    };

    await runProjectionStore.save({
      ...projection,
      run: updatedRun,
      adapterRunId,
      events: [
        ...projection.events,
        pollEvent,
        ...(succeeded
          ? []
          : [
              {
                ...pollEvent,
                id: `event-${runId}-worker-failed-a${attempt}`,
                type: "run_failed" as const,
                payload: { adapterState: status.state, message: status.summary, attempt }
              }
            ])
      ],
      nextAction: succeeded ? "retry" : "escalate",
      workerSummary: succeeded
        ? `Adapter ${adapterId} finished; collecting evidence.`
        : `Worker ${adapterId} did not succeed: ${status.summary ?? status.state}`,
      updatedAt: occurredAt
    });

    getProcessMetrics().incrementCounter(ACP_METRICS.adapterPollCompleted);
    if (!succeeded) {
      log.warn("worker did not succeed; run failed", { adapterState: status.state });
      getProcessMetrics().incrementCounter(ACP_METRICS.runsFailed);
      return { runId, status: "worker_failed" };
    }

    const runTaskQueue = createRunTaskQueue(redis);
    await runTaskQueue.add(
      "run-task",
      { runId, taskId, task } satisfies RunTaskJobData,
      { jobId: `run-task-${runId}-a${attempt}-after-poll-${pollAttempt}` }
    );

    log.info("adapter poll completed; run-task re-queued", { adapterState: status.state });
    return { runId, status: "adapter_poll_completed" };
  }

  const maxAttempts = resolveMaxPollAttempts();
  if (pollAttempt >= maxAttempts) {
    const timeoutAt = occurredAt;
    const timeoutEvent: Event = {
      id: `event-${runId}-adapter-poll-timeout-${pollAttempt}`,
      runId,
      taskId,
      type: "run_failed",
      occurredAt: timeoutAt,
      source: "worker",
      payload: {
        adapterRunId,
        adapterId,
        pollAttempt,
        message: `Adapter poll exceeded max attempts (${maxAttempts}).`
      }
    };

    await runProjectionStore.save({
      ...projection,
      run: {
        ...projection.run,
        state: "failed",
        updatedAt: timeoutAt,
        metadata: {
          ...projection.run.metadata,
          adapterPoll: {
            pollAttempt,
            timedOutAt: timeoutAt,
            maxAttempts
          }
        }
      },
      events: [...projection.events, pollEvent, timeoutEvent],
      nextAction: "escalate",
      workerSummary: `Adapter ${adapterId} poll timed out after ${maxAttempts} attempts.`,
      updatedAt: timeoutAt
    });

    log.warn("adapter poll timed out", { pollAttempt, maxAttempts });
    getProcessMetrics().incrementCounter(ACP_METRICS.adapterPollTimedOut);
    return { runId, status: "adapter_poll_timed_out" };
  }

  await runProjectionStore.save({
    ...projection,
    run: {
      ...projection.run,
      state: "waiting_for_external_event",
      updatedAt: occurredAt,
      metadata: {
        ...projection.run.metadata,
        adapterStatusResult: status,
        adapterPoll: {
          pollAttempt,
          lastPolledAt: occurredAt,
          adapterState: status.state
        }
      }
    },
    events: [...projection.events, pollEvent],
    nextAction: "retry",
    workerSummary: `Polling adapter ${adapterId} (${status.state}).`,
    updatedAt: occurredAt
  });

  const adapterPollQueue = createAdapterPollQueue(redis);
  const nextAttempt = pollAttempt + 1;
  await adapterPollQueue.add(
    "adapter-poll",
    {
      runId,
      taskId,
      task,
      adapterRunId,
      adapterId,
      pollAttempt: nextAttempt
    },
    {
      jobId: `adapter-poll-${runId}-a${attempt}-${nextAttempt}`,
      delay: resolvePollDelayMs(nextAttempt)
    }
  );

  return { runId, status: "adapter_poll_rescheduled" };
}
