import type { RunState } from "@acp/contracts";
import { AllowedTransitions } from "./lifecycle.ts";

export function canTransitionRunState(fromState: RunState, toState: RunState): boolean {
  return AllowedTransitions.get(fromState)?.includes(toState) ?? false;
}

export function transitionRunState(fromState: RunState, toState: RunState): RunState {
  if (!canTransitionRunState(fromState, toState)) {
    throw new Error(`Invalid run state transition: ${fromState} -> ${toState}`);
  }

  return toState;
}
