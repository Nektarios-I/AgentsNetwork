export const TERMINAL_RUN_STATES = new Set(["completed", "failed", "cancelled", "escalated"]);

export const DEFAULT_ADAPTER = "cursor-agent";
export const DEFAULT_POLICY = "local-dev-policy";

export const ADAPTER_IDS = [
  "cursor-agent",
  "copilot-pr",
  "aider",
  "claude-code",
  "gemini-cli",
  "continue"
] as const;
