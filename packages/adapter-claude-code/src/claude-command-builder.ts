import type { Task } from "@acp/contracts";

export function buildClaudeCommand(task: Task): string[] {
  const args = ["run", "--prompt", task.objective];
  if (task.instructions) {
    args.push("--context", task.instructions);
  }

  return args;
}
