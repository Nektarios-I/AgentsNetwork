import { describe, expect, it } from "vitest";
import { isTerminalRunState, TERMINAL_STATES } from "../../scripts/dev-cli-terminal.mjs";

describe("M6 CLI follow terminal-state contract", () => {
  it("treats only completed/failed/cancelled/escalated as terminal", () => {
    expect([...TERMINAL_STATES].sort()).toEqual(["cancelled", "completed", "escalated", "failed"]);
  });

  it("does not treat awaiting_* or waiting_for_external_event as terminal", () => {
    expect(isTerminalRunState("awaiting_approval")).toBe(false);
    expect(isTerminalRunState("awaiting_human")).toBe(false);
    expect(isTerminalRunState("waiting_for_external_event")).toBe(false);
    expect(isTerminalRunState("running")).toBe(false);
    expect(isTerminalRunState("queued")).toBe(false);
  });

  it("treats terminal operator outcomes as terminal", () => {
    expect(isTerminalRunState("completed")).toBe(true);
    expect(isTerminalRunState("failed")).toBe(true);
    expect(isTerminalRunState("cancelled")).toBe(true);
    expect(isTerminalRunState("escalated")).toBe(true);
  });
});
