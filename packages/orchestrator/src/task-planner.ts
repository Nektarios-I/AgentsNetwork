import type { Task } from "@acp/contracts";

export interface PlannedStep {
  id: string;
  objective: string;
  evidenceExpected: string[];
}

export interface TaskPlan {
  taskId: string;
  steps: PlannedStep[];
}

export function createTaskPlan(task: Task): TaskPlan {
  return {
    taskId: task.id,
    steps: [
      {
        id: `${task.id}:plan`,
        objective: task.objective,
        evidenceExpected: [...task.evidenceRequirements]
      }
    ]
  };
}
