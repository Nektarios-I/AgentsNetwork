export const TERMINAL_STATES = new Set(["completed", "failed", "cancelled", "escalated"]);

export function isTerminalRunState(state) {
  return TERMINAL_STATES.has(state);
}
