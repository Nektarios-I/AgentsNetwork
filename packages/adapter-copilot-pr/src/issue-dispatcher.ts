import type { Task } from "@acp/contracts";

export interface CopilotIssueDispatch {
  title: string;
  body: string;
}

export function buildCopilotIssueDispatch(task: Task, runId?: string): CopilotIssueDispatch {
  return {
    title: task.objective,
    body: [
      `Task ID: ${task.id}`,
      runId ? `Run ID: ${runId}` : undefined,
      `Worker: ${task.workerAdapterId}`,
      `Policy: ${task.policyProfile}`,
      `Objective: ${task.objective}`,
      task.instructions ? `Instructions: ${task.instructions}` : undefined
    ]
      .filter((line): line is string => Boolean(line))
      .join("\n")
  };
}
