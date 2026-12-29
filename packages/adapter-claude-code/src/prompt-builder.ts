import type { ExecutionContext } from "@acp/contracts";

export function build_claude_prompt(context: ExecutionContext): string {
  const { objective = "Complete the assigned development task.", instructions } = context.environment;
  return [
    `Task: ${objective}`,
    ...(instructions?.trim() ? ["", "Instructions:", instructions.trim()] : []),
    "",
    "You are in a copy of the project made for this task. You can read, create and edit files in it, but you cannot run commands.",
    "If the project has a CLAUDE.md or AGENTS.md, read it first and follow its rules for code.",
    "The project's tests run after you finish, and a reviewer checks your change. You then get what they found.",
    "Make a small, focused change, and complete it without asking questions, because nobody can answer now.",
    "Finish with a short summary of what you changed and what you are unsure about."
  ].join("\n");
}

export function build_continue_prompt(previous: string): string {
  return `You were interrupted. Check what is already done, and complete the rest. This was the request:\n\n${previous}`;
}
