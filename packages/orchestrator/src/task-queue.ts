import type { QueueStatus, Run } from "@acp/contracts";

type QueuedRun = { run: Run };

export function queue_status(
  entry: { run_id?: string; start_error?: string },
  projection: QueuedRun | undefined,
  /** Status of the task this one depends on; "missing" when it was removed. */
  prerequisite?: QueueStatus | "missing"
): QueueStatus {
  if (entry.start_error) {
    return "failed";
  }
  if (!entry.run_id) {
    return prerequisite === "failed" || prerequisite === "blocked" || prerequisite === "missing" ? "blocked" : "waiting";
  }

  const run = projection?.run;
  switch (run?.state) {
    case "awaiting_human":
    case "awaiting_approval":
      return "needs_me";
    case "failed":
    case "cancelled":
    case "escalated":
      return "failed";
    case "completed": {
      // The result is ready for others only when it is on the run's branch.
      const workspace = run.metadata.workspace as { removed_at?: string } | undefined;
      return workspace && !workspace.removed_at ? "running" : "finished";
    }
    default:
      return "running";
  }
}
