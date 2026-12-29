import { is_run_ended, type Event } from "@acp/contracts";
import type { RunProjection } from "@acp/persistence";
import { createCancelRunQueue } from "@acp/worker-queues";
import type { DependencyContainer } from "../server/dependency-container.ts";

/** Nobody needs to answer for a run that is over. */
async function close_open_questions(dependencies: DependencyContainer, run_id: string, now: string): Promise<void> {
  for (const record of await dependencies.approvalStore.listByRunId(run_id)) {
    if (record.status === "pending") {
      await dependencies.approvalStore.save({ ...record, status: "invalidated" });
    }
  }
  for (const record of await dependencies.humanRequestStore.listByRunId(run_id)) {
    if (record.status === "open" || record.status === "deferred") {
      await dependencies.humanRequestStore.save({ ...record, status: "rejected", responded_at: now, responded_by: "system" });
    }
  }
}

/** Undefined when the run has already ended. The worker process then stops the provider's work. */
export async function cancel_run(
  dependencies: DependencyContainer,
  run_id: string,
  input: { summary: string; payload?: Record<string, unknown>; events?: Event[]; still_valid?: (run: RunProjection) => boolean }
): Promise<RunProjection | undefined> {
  const now = new Date().toISOString();
  const saved = await dependencies.runProjectionStore.update(run_id, (current) => {
    if (is_run_ended(current.run.state) || input.still_valid?.(current) === false) {
      return undefined;
    }

    const event = (type: "run_cancel_requested" | "run_cancelled"): Event => ({
      id: `event-${run_id}-${type}-${Date.parse(now)}`,
      runId: run_id,
      taskId: current.run.taskId,
      type,
      occurredAt: now,
      source: "control-plane",
      payload: input.payload ?? {}
    });

    return {
      ...current,
      run: { ...current.run, state: "cancelled", waiting: undefined, phase: "cancelled", actor: "human", updatedAt: now },
      nextAction: "cancel",
      workerSummary: input.summary,
      cancellation: {
        requested_at: now,
        message: current.adapterRunId ? "Asking the worker to stop." : "No work had been submitted yet."
      },
      events: [...current.events, ...(input.events ?? []), event("run_cancel_requested"), event("run_cancelled")],
      updatedAt: now
    };
  });

  if (saved) {
    await close_open_questions(dependencies, run_id, now);
    await createCancelRunQueue(dependencies.redis).add("cancel-run", { runId: run_id });
  }
  return saved;
}
