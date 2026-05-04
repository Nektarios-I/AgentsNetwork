import type { Task } from "@acp/contracts";

export function buildGeminiCommand(task: Task): string[] {
  const args = ["--prompt", task.objective];
  if (task.instructions) {
    args.push("--context", task.instructions);
  }

  return args;
}
