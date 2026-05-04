import type { Task } from "@acp/contracts";

export interface CopilotIssueDispatch {
  title: string;
  body: string;
}

export function buildCopilotIssueDispatch(task: Task): CopilotIssueDispatch {
  return {
    title: task.objective,
    body: [
      `Task ID: ${task.id}`,
      `Worker: ${task.workerAdapterId}`,
      `Policy: ${task.policyProfile}`,
      `Objective: ${task.objective}`
    ].join("\n")
  };
}
