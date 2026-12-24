import type { PolicyConfig, Run } from "@acp/contracts";
import type { NextAction } from "./next-action-resolver.ts";

/** Fix cycles since the user last answered: an answer allows a new series. */
function cyclesUsed(run: Run): number {
  const counted_from = (run.metadata as { cycles_counted_from?: number } | undefined)?.cycles_counted_from;
  return run.currentAttempt - (counted_from ?? 0);
}

export function resolveActionWithRemediationPolicy(
  nextAction: NextAction,
  run: Run,
  policy: PolicyConfig
): NextAction {
  if (nextAction !== "remediate") {
    return nextAction;
  }

  if (policy.remediation?.enabled === false) {
    return "escalate";
  }

  const maxCycles = policy.remediation?.maxCycles ?? 3;
  if (cyclesUsed(run) >= maxCycles) {
    return "escalate";
  }

  return "remediate";
}

export function canScheduleRemediation(run: Run, policy: PolicyConfig): boolean {
  if (policy.remediation?.enabled === false) {
    return false;
  }

  const maxCycles = policy.remediation?.maxCycles ?? 3;
  return cyclesUsed(run) < maxCycles;
}
