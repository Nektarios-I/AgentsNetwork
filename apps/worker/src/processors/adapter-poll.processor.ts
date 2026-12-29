import type { Job } from "bullmq";
import type { Redis as RedisClient } from "ioredis";
import type { Event, Run, RunState } from "@acp/contracts";
import type { AdapterPollJobData, RunTaskJobData } from "@acp/worker-queues";
import { createAdapterPollQueue, createRunTaskQueue } from "@acp/worker-queues";
import { ProviderPauseStore, type AdapterRunRecordStore, type RunProjectionStore } from "@acp/persistence";
import type { StructuredLogger } from "@acp/observability";
import { createConsoleLogger, getProcessMetrics, ACP_METRICS } from "@acp/observability";
import { resolveIntegrationConfiguration } from "@acp/config-loader";
import { resolveWorkerAdapter } from "../adapters/resolve-adapter.ts";
import { isTerminalAdapterStatus } from "../integration/async-adapter.ts";
import { RunEndedError, advance_run } from "../integration/run-control.ts";
import { PlanLimitError, note_postponed, settle_worker_call, type WorkerCall } from "../integration/spend-guard.ts";

/** In every other state the run does not wait for its worker, so a late poll must not touch it. */
const POLLED_STATES: ReadonlySet<RunState> = new Set(["waiting_for_external_event", "running", "collecting_evidence"]);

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
  try {
    return await pollAdapter(job, runProjectionStore, adapterRunRecordStore, redis, logger);
  } catch (error) {
    if (error instanceof RunEndedError) {
      return { runId: job.data.runId, status: "run_ended" };
    }
    throw error;
  }
}

async function pollAdapter(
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

  const last_poll = (projection.run.metadata.adapterPoll as { pollAttempt?: number } | undefined)?.pollAttempt ?? 0;
  if (!POLLED_STATES.has(projection.run.state) || projection.adapterRunId !== adapterRunId || last_poll >= pollAttempt) {
    log.info("adapter poll skipped; the run has moved on", { state: projection.run.state, last_poll, pollAttempt });
    return { runId, status: "adapter_poll_obsolete" };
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
    const reportedRun = (run: Run): Run => ({
      ...run,
      state: succeeded ? "collecting_evidence" : "failed",
      updatedAt: occurredAt,
      metadata: {
        ...run.metadata,
        adapterStatusResult: status,
        adapterPoll: {
          pollAttempt,
          completedAt: occurredAt,
          terminalState: status.state
        }
      }
    });

    await advance_run(runProjectionStore, runId, (current) => ({
      ...current,
      run: reportedRun(current.run),
      events: [
        ...current.events,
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
    }));

    getProcessMetrics().incrementCounter(ACP_METRICS.adapterPollCompleted);
    if (!succeeded) {
      await settle_worker_call(redis, projection.run.metadata.worker_call as WorkerCall | undefined, status.usage);
      log.warn("worker did not succeed; run failed", { adapterState: status.state });
      getProcessMetrics().incrementCounter(ACP_METRICS.runsFailed);
      return { runId, status: "worker_failed" };
    }

    const runTaskQueue = createRunTaskQueue(redis);
    // The run's state, not a job id, makes sure that it continues once.
    await runTaskQueue.add("run-task", { runId, taskId, task } satisfies RunTaskJobData);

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

    await advance_run(runProjectionStore, runId, (current) => ({
      ...current,
      run: {
        ...current.run,
        state: "failed",
        updatedAt: timeoutAt,
        metadata: {
          ...current.run.metadata,
          adapterPoll: {
            pollAttempt,
            timedOutAt: timeoutAt,
            maxAttempts
          }
        }
      },
      events: [...current.events, pollEvent, timeoutEvent],
      nextAction: "escalate",
      workerSummary: `Adapter ${adapterId} poll timed out after ${maxAttempts} attempts.`,
      updatedAt: timeoutAt
    }));

    log.warn("adapter poll timed out", { pollAttempt, maxAttempts });
    getProcessMetrics().incrementCounter(ACP_METRICS.adapterPollTimedOut);
    return { runId, status: "adapter_poll_timed_out" };
  }

  await advance_run(runProjectionStore, runId, (current) => ({
    ...current,
    run: {
      ...current.run,
      state: "waiting_for_external_event",
      phase: current.run.phase === "plan_limit" ? undefined : current.run.phase,
      updatedAt: occurredAt,
      metadata: {
        ...current.run.metadata,
        // A pause took the time limit away.
        deadline_at:
          current.run.metadata.deadline_at ?? new Date(Date.now() + integration.limits.runTimeMs).toISOString(),
        adapterStatusResult: status,
        adapterPoll: {
          pollAttempt,
          lastPolledAt: occurredAt,
          adapterState: status.state
        }
      }
    },
    events: [...current.events, pollEvent],
    nextAction: "retry",
    workerSummary: `Polling adapter ${adapterId} (${status.state}).`,
    updatedAt: occurredAt
  }));

  const adapterPollQueue = createAdapterPollQueue(redis);
  const nextAttempt = pollAttempt + 1;
  let delay = resolvePollDelayMs(nextAttempt);
  if (status.paused) {
    await new ProviderPauseStore(redis).pause(adapterId, status.paused.until);
    const pause = new PlanLimitError(adapterId, status.paused.until, status.paused.reason);
    await note_postponed(runProjectionStore, runId, pause);
    delay = pause.delay_ms;
    log.warn("run waits for the provider's plan", { until: status.paused.until });
  }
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
      delay
    }
  );

  return { runId, status: "adapter_poll_rescheduled" };
}
