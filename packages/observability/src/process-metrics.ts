import type { MetricRegistry } from "./metrics.ts";
import { createInMemoryMetricRegistry } from "./metrics.ts";

let processRegistry: MetricRegistry | undefined;

export function getProcessMetrics(): MetricRegistry {
  if (!processRegistry) {
    processRegistry = createInMemoryMetricRegistry();
  }

  return processRegistry;
}

export const ACP_METRICS = {
  tasksSubmitted: "acp_tasks_submitted_total",
  runsCompleted: "acp_runs_completed_total",
  runsEscalated: "acp_runs_escalated_total",
  runsFailed: "acp_runs_failed_total",
  remediationQueued: "acp_remediation_queued_total",
  adapterPollScheduled: "acp_adapter_poll_scheduled_total",
  adapterPollCompleted: "acp_adapter_poll_completed_total",
  adapterPollTimedOut: "acp_adapter_poll_timed_out_total",
  webhooksGitHub: "acp_webhooks_github_total",
  webhooksGitHubDuplicate: "acp_webhooks_github_duplicate_total",
  webhooksCursor: "acp_webhooks_cursor_total",
  webhooksCursorDuplicate: "acp_webhooks_cursor_duplicate_total",
  runTaskJobs: "acp_run_task_jobs_total"
} as const;
