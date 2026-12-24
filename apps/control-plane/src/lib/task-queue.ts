import type { QueueEntry, QueueStatus } from "@acp/contracts";
import { resolveIntegrationConfiguration } from "@acp/config-loader";
import { queue_status } from "@acp/orchestrator";
import { QueueStore, type RunProjection } from "@acp/persistence";
import type { DependencyContainer } from "../server/dependency-container.ts";
import { check_task, new_run_id, submit_task } from "./submit-task.ts";

export interface QueueItem {
  entry: QueueEntry;
  status: QueueStatus;
  projection?: RunProjection;
}

let last: Promise<unknown> = Promise.resolve();

/** One change of the queue at a time. Only the control plane changes it. */
export function with_queue<T>(work: () => Promise<T>): Promise<T> {
  const result = last.then(work);
  last = result.catch(() => undefined);
  return result;
}

export async function read_queue(dependencies: DependencyContainer): Promise<QueueItem[]> {
  const items = new Map<string, QueueItem>();
  // A task can only depend on one that was added before it.
  for (const entry of await new QueueStore(dependencies.redis).list()) {
    const projection = entry.run_id ? await dependencies.runProjectionStore.findByRunId(entry.run_id) : undefined;
    const prerequisite = entry.after ? (items.get(entry.after)?.status ?? "missing") : undefined;
    items.set(entry.id, { entry, projection, status: queue_status(entry, projection, prerequisite) });
  }
  return [...items.values()];
}

/** Starts the next tasks. A task that waits for the user does not hold up the others. */
export function advance_queue(dependencies: DependencyContainer): Promise<void> {
  return with_queue(async () => {
    const store = new QueueStore(dependencies.redis);
    const { queueConcurrency } = resolveIntegrationConfiguration().limits;
    const items = await read_queue(dependencies);
    let running = items.filter(({ status }) => status === "running").length;

    for (const { entry, projection, status } of items) {
      const interrupted = entry.run_id !== undefined && !projection && status === "running";
      if (!interrupted && (status !== "waiting" || running >= queueConcurrency)) {
        continue;
      }
      const prerequisite = items.find((item) => item.entry.id === entry.after);
      if (!interrupted && prerequisite && prerequisite.status !== "finished") {
        continue;
      }

      const run_id = entry.run_id ?? new_run_id();
      const started = { ...entry, run_id };
      await store.save(started);
      try {
        const base = prerequisite?.projection?.run.metadata.workspace as
          | { branch: string; head_commit?: string }
          | undefined;
        const { targetRepository } = entry.task;
        await submit_task(
          dependencies,
          check_task(
            base?.head_commit ? { ...entry.task, targetRepository: { ...targetRepository, ref: base.head_commit } } : entry.task
          ),
          { run_id, metadata: { queue_id: entry.id, ...(base ? { base_branch: base.branch } : {}) } }
        );
        running += interrupted ? 0 : 1;
        dependencies.logger.info("queued task started", { queueId: entry.id, runId: run_id });
      } catch (error) {
        // For example a policy that was removed after the task was added.
        await store.save({ ...started, start_error: error instanceof Error ? error.message : String(error) });
      }
    }
  });
}
