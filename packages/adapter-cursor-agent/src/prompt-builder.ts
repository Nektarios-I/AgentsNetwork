import type { ExecutionContext } from "@acp/contracts";

export function buildCursorAgentPrompt(context: ExecutionContext): string {
  const objective = context.environment.objective ?? "Complete the assigned development task.";
  const instructions = context.environment.instructions?.trim();
  const repo = `${context.repository.owner}/${context.repository.name}`;
  const ref = context.repository.ref ?? "HEAD";

  const lines = [
    `Repository: ${repo}@${ref}`,
    `ACP task: ${context.taskId}`,
    `ACP run: ${context.runId}`,
    "",
    `Objective: ${objective}`
  ];

  if (instructions) {
    lines.push("", "Additional instructions:", instructions);
  }

  lines.push(
    "",
    "Produce reviewable changes with clear validation steps. Prefer minimal, focused diffs."
  );

  return lines.join("\n");
}
