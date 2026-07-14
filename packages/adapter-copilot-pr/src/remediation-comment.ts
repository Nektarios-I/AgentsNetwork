export function formatCopilotRemediationComment(instructions: string): string {
  const trimmed = instructions.trim();
  if (trimmed.startsWith("@copilot")) {
    return trimmed;
  }

  return `@copilot\n\n${trimmed}`;
}
