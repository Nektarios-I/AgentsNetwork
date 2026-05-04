import type { Job } from "bullmq";

export async function processSyncEventsTask(job: Job): Promise<{ runId: string; source: string }> {
  return {
    runId: String(job.data?.runId ?? job.id ?? "unknown-run"),
    source: String(job.data?.source ?? "unknown")
  };
}
