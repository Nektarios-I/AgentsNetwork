import { RUN_TRANSITIONS, RunStateSchema, type RunState } from "@acp/contracts";

export const RunStates: ReadonlyArray<RunState> = RunStateSchema.options;

export const AllowedTransitions: ReadonlyMap<RunState, ReadonlyArray<RunState>> = new Map(
  RunStates.map((state) => [state, RUN_TRANSITIONS[state]])
);
