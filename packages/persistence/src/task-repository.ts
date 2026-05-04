import type { Task } from "@acp/contracts";

export class TaskRepository {
  private readonly tasks = new Map<string, Task>();

  save(task: Task): Task {
    this.tasks.set(task.id, task);
    return task;
  }

  findById(taskId: string): Task | undefined {
    return this.tasks.get(taskId);
  }
}
