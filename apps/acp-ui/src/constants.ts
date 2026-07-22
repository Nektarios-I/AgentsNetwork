export const TERMINAL_RUN_STATES = new Set(["completed", "failed", "cancelled", "escalated"]);

export const ADAPTER_IDS = [
  "copilot-pr",
  "cursor-agent",
  "aider",
  "claude-code",
  "gemini-cli",
  "continue"
] as const;
