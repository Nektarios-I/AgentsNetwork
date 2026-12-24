import type { AgentAdapter } from "@acp/adapter-sdk";
import { is_run_ended } from "@acp/contracts";
import type { RunProjection, RunProjectionStore } from "@acp/persistence";

/** The run was cancelled or ended while a job was still working on it. */
export class RunEndedError extends Error {
  constructor(run_id: string) {
    super(`Run ${run_id} has already ended.`);
    this.name = "RunEndedError";
  }
}

/** Saves a step of a run that is still active. A run that ended meanwhile stays as it is. */
export async function advance_run(
  store: RunProjectionStore,
  run_id: string,
  change: (current: RunProjection) => RunProjection
): Promise<RunProjection> {
  const saved = await store.update(run_id, (current) =>
    is_run_ended(current.run.state) ? undefined : change(current)
  );
  if (!saved) {
    throw new RunEndedError(run_id);
  }
  return saved;
}

/** Aborts as soon as the run has ended, so that long local work can stop. */
export function watch_run_end(
  store: RunProjectionStore,
  run_id: string,
  interval_ms = 1_000
): { signal: AbortSignal; stop: () => void } {
  const controller = new AbortController();
  const timer = setInterval(() => {
    void store
      .findByRunId(run_id)
      .then((projection) => {
        if (projection && is_run_ended(projection.run.state)) {
          controller.abort();
        }
      })
      .catch(() => undefined);
  }, interval_ms);
  return { signal: controller.signal, stop: () => clearInterval(timer) };
}

/** Asks the provider to stop, and records on the run whether it did. */
export async function stop_worker(
  store: RunProjectionStore,
  adapter: AgentAdapter,
  run_id: string,
  options: { again?: boolean } = {}
): Promise<void> {
  const projection = await store.findByRunId(run_id);
  if (!projection?.adapterRunId || !is_run_ended(projection.run.state)) {
    return;
  }
  if (projection.cancellation?.worker_stopped !== undefined && !options.again) {
    return;
  }

  const result = await adapter.cancel(projection.adapterRunId).catch((error: unknown) => ({
    stopped: false,
    message: `The worker could not be stopped: ${error instanceof Error ? error.message : String(error)}`
  }));

  await store.update(run_id, (current) => ({
    ...current,
    cancellation: {
      requested_at: current.cancellation?.requested_at ?? new Date().toISOString(),
      worker_stopped: result.stopped,
      message: result.message
    }
  }));
}

/** Undefined when the run had already ended. */
export async function fail_run(store: RunProjectionStore, run_id: string, message: string): Promise<RunProjection | undefined> {
  const now = new Date().toISOString();
  return store.update(run_id, (current) =>
    is_run_ended(current.run.state)
      ? undefined
      : {
          ...current,
          run: { ...current.run, state: "failed", phase: "failed", updatedAt: now },
          nextAction: "escalate",
          workerSummary: message,
          events: [
            ...current.events,
            {
              id: `event-${run_id}-failed-${Date.now()}`,
              runId: run_id,
              taskId: current.run.taskId,
              type: "run_failed",
              occurredAt: now,
              source: "worker",
              payload: { message }
            }
          ],
          updatedAt: now
        }
  );
}
