import { randomUUID } from "node:crypto";

// Imports nothing of ACP: vi.mock loads this file while the worker is still loading.
type WorkerState = "completed" | "failed" | "running" | "cancelled";

export const worker = {
  edits: [] as Array<(cwd: string) => void>,
  submissions: [] as Array<Record<string, string>>,
  followups: [] as string[],
  cancelled: [] as string[],
  state: "completed" as WorkerState,
  can_stop: true,
  before_return: undefined as undefined | ((step: "submit" | "followup" | "references") => Promise<void> | void)
};

export function resetWorker(): void {
  Object.assign(worker, {
    edits: [],
    submissions: [],
    followups: [],
    cancelled: [],
    state: "completed",
    can_stop: true,
    before_return: undefined
  });
}

/** The folder each run works in, as ACP gave it to the worker. */
export const folders = new Map<string, string>();

/** Stands in for apps/worker/src/adapters/resolve-adapter.ts. */
export const fakeAdapterModule = {
  resolveWorkerAdapter: async (_id: string, integration: { cursor: { workspaceRoot?: string } }) => {
    const edit = (run_id: string) =>
      worker.edits.shift()?.(folders.get(run_id) ?? integration.cursor.workspaceRoot ?? "");
    return {
      manifest: { id: "cursor-agent" },
      adapter: {
        submitTask: async (context: { environment: Record<string, string>; workspace_path?: string }) => {
          const adapterRunId = `fake-${randomUUID()}`;
          worker.submissions.push(context.environment);
          if (context.workspace_path) {
            folders.set(adapterRunId, context.workspace_path);
          }
          edit(adapterRunId);
          await worker.before_return?.("submit");
          return { adapterRunId, state: "submitted", isSynchronous: false };
        },
        getStatus: async () => ({ state: worker.state, summary: `Fake worker ${worker.state}` }),
        collectReferences: async () => {
          await worker.before_return?.("references");
          return ["fake:worker"];
        },
        sendFollowup: async (run_id: string, instructions: string) => {
          worker.followups.push(instructions);
          edit(run_id);
          await worker.before_return?.("followup");
        },
        cancel: async (id: string) => {
          worker.cancelled.push(id);
          return worker.can_stop
            ? { stopped: true, message: "The worker was stopped." }
            : { stopped: false, message: "This provider cannot stop work." };
        }
      }
    };
  }
};
