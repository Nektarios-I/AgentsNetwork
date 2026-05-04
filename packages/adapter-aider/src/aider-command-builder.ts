import type { Task } from "@acp/contracts";

export function buildAiderCommand(task: Task): string[] {
  const args = ["--message", task.objective];
  if (task.instructions) {
    args.push("--message", task.instructions);
  }

  return args;
}
