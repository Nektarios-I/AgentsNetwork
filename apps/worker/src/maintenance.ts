import type { Redis as RedisClient } from "ioredis";
import { resolveIntegrationConfiguration } from "@acp/config-loader";
import { is_run_ended } from "@acp/contracts";
import { captureWorkspaceSnapshot, commitReviewedChange, removeRunWorktree, type RunWorktree } from "@acp/evidence";
import type { StructuredLogger } from "@acp/observability";
import { buildRemediationInstructions } from "@acp/orchestrator";
import type { AdapterRunRecordStore, RunProjection, RunProjectionStore } from "@acp/persistence";
import {
  createAdapterPollQueue,
  createCancelRunQueue,
  createRemediationQueue,
  createRunTaskQueue
} from "@acp/worker-queues";
import { resolveWorkerAdapter } from "./adapters/resolve-adapter.ts";
import { deliver_if_due } from "./integration/deliver-pull-request.ts";
import { fail_run, stop_worker } from "./integration/run-control.ts";
import type { WorkspaceBaseline } from "./integration/run-evidence.ts";

export interface SweepInput {
  store: RunProjectionStore;
  records: AdapterRunRecordStore;
  redis: RedisClient;
  logger: Pick<StructuredLogger, "info" | "warn">;
  /** A run without a job is left alone this long, because its job may be about to be added. */
  idle_ms?: number;
}

const RECENT_RUNS = 500;
/** Older runs were abandoned, for example by an earlier version. Restarting them could cost money unasked. */
const MAX_IDLE_MS = 7 * 24 * 3_600_000;

/** Runs that wait for a person or for GitHub are not ACP's to move on. */
function is_working({ run, nextAction }: RunProjection): boolean {
  return (
    !is_run_ended(run.state) &&
    run.state !== "awaiting_approval" &&
    run.state !== "awaiting_human" &&
    nextAction !== "await_checks"
  );
}

async function runs_with_jobs(redis: RedisClient): Promise<Set<string>> {
  const queues = [
    createRunTaskQueue(redis),
    createRemediationQueue(redis),
    createAdapterPollQueue(redis),
    createCancelRunQueue(redis)
  ];
  const jobs = await Promise.all(
    queues.map((queue) => queue.getJobs(["active", "waiting", "delayed", "prioritized", "paused"]))
  );
  return new Set(jobs.flat().flatMap((job) => (job ? [job.data.runId] : [])));
}

/** Adds the job that a crash between saving and queueing lost. Every job checks the run's state itself. */
async function requeue(redis: RedisClient, projection: RunProjection): Promise<void> {
  const { run, task, adapterRunId, human_answers, last_review } = projection;
  if (!task) {
    return;
  }

  const ids = { runId: run.id, taskId: task.id, task };
  const fix_request = run.metadata.fix_request as { attempt: number; sent: boolean } | undefined;
  const fix_unknown = run.state === "running" && fix_request?.sent === false;
  if (run.state === "remediation_requested" || fix_unknown) {
    await createRemediationQueue(redis).add("remediation", {
      ...ids,
      adapterRunId,
      instructions: buildRemediationInstructions(last_review?.decision, human_answers),
      attempt: fix_unknown ? run.currentAttempt - 1 : run.currentAttempt
    });
    return;
  }

  if (run.state === "waiting_for_external_event") {
    const { pollAttempt } = (run.metadata.adapterPoll ?? {}) as { pollAttempt?: number };
    await createAdapterPollQueue(redis).add("adapter-poll", {
      ...ids,
      adapterRunId,
      adapterId: run.adapterId,
      pollAttempt: (pollAttempt ?? 0) + 1
    });
    return;
  }

  await createRunTaskQueue(redis).add("run-task", ids);
}

/** Keeps a run's work on its branch and removes its folder. A failed run keeps it for a resume. */
async function close_workspace({ store, logger }: SweepInput, projection: RunProjection): Promise<void> {
  const { run, task } = projection;
  const workspace = run.metadata.workspace as (RunWorktree & { removed_at?: string }) | undefined;
  const baseline = run.metadata.workspace_baseline as WorkspaceBaseline | undefined;
  if (!workspace || !baseline || workspace.removed_at || run.state === "failed") {
    return;
  }

  const { commit, withheld } = await commitReviewedChange({
    worktree: workspace,
    baseline: baseline.snapshot,
    // A run that was cancelled before its review has no reviewed snapshot.
    snapshot:
      (run.metadata.reviewed_snapshot as string | undefined) ?? (await captureWorkspaceSnapshot(workspace.path)),
    message: `${task?.objective.split("\n")[0]?.slice(0, 72) ?? run.id}\n\nACP run ${run.id} (${run.state})`
  });
  await removeRunWorktree(workspace.repository, workspace.path);
  await store.update(run.id, (current) => ({
    ...current,
    run: {
      ...current.run,
      metadata: {
        ...current.run.metadata,
        workspace: { ...workspace, head_commit: commit, withheld_files: withheld, removed_at: new Date().toISOString() }
      }
    }
  }));
  logger.info("run workspace closed", { runId: run.id, branch: workspace.branch, withheld });
}

/** Ends runs over their time limit, repairs runs whose job was lost, and cleans up after ended ones. */
export async function sweep_runs(input: SweepInput): Promise<void> {
  const { store, records, redis, logger, idle_ms = 60_000 } = input;
  const now = Date.now();
  // Read before the runs: a job that is added later belongs to a run that was just saved.
  const with_jobs = await runs_with_jobs(redis);

  for (const id of await store.listRecentIds(RECENT_RUNS)) {
    try {
      const projection = await store.findByRunId(id);
      if (!projection) {
        continue;
      }

      const { run } = projection;
      if (is_run_ended(run.state)) {
        // Its worker may still have to be stopped.
        if (!with_jobs.has(id)) {
          await close_workspace(input, projection);
          const closed = await store.findByRunId(id);
          const delivery = closed && (await deliver_if_due(store, redis, closed));
          if (delivery) {
            logger.info("pull request", { runId: id, status: delivery.status, url: delivery.url, error: delivery.error });
          }
        }
        continue;
      }
      if (!is_working(projection)) {
        continue;
      }

      const idle = now - Date.parse(projection.updatedAt);
      const deadline = Date.parse(String(run.metadata.deadline_at ?? ""));
      if (deadline <= now) {
        await fail_run(store, id, "Stopped: the run reached its time limit (ACP_RUN_TIME_LIMIT_MS).");
        const { adapter } = await resolveWorkerAdapter(run.adapterId, resolveIntegrationConfiguration(), {
          adapterRunRecordStore: records
        });
        await stop_worker(store, adapter, id);
        logger.warn("run stopped at its time limit", { runId: id });
      } else if (!with_jobs.has(id) && idle >= idle_ms && idle <= MAX_IDLE_MS) {
        await requeue(redis, projection);
        logger.warn("run had no job; queued again", { runId: id, state: run.state });
      }
    } catch (error) {
      logger.warn("run could not be checked; trying again later", {
        runId: id,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
}
