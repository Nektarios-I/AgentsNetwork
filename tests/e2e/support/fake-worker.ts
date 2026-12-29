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

/** Stands in for apps/worker/src/adapters/resolve-adapter.ts. */
export const fakeAdapterModule = {
  resolveWorkerAdapter: async (_id: string, integration: { cursor: { workspaceRoot?: string } }) => {
    const edit = () => worker.edits.shift()?.(integration.cursor.workspaceRoot ?? "");
    return {
      manifest: { id: "cursor-agent" },
      adapter: {
        submitTask: async (context: { environment: Record<string, string> }) => {
          worker.submissions.push(context.environment);
          edit();
          await worker.before_return?.("submit");
          return { adapterRunId: `fake-${randomUUID()}`, state: "submitted", isSynchronous: false };
        },
        getStatus: async () => ({ state: worker.state, summary: `Fake worker ${worker.state}` }),
        collectReferences: async () => {
          await worker.before_return?.("references");
          return ["fake:worker"];
        },
        sendFollowup: async (_run: string, instructions: string) => {
          worker.followups.push(instructions);
          edit();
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
