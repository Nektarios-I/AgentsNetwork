import type { Job } from "bullmq";

export async function processReviewTask(job: Job): Promise<{ runId: string; status: string }> {
  const runId = String(job.data?.runId ?? job.id ?? "unknown-run");
  return {
    runId,
    status: "review_pending"
  };
}
