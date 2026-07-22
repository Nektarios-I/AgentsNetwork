import type { PolicyConfig, Run } from "@acp/contracts";
import type { NextAction } from "./next-action-resolver.ts";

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
  if (run.currentAttempt >= maxCycles) {
    return "escalate";
  }

  return "remediate";
}

export function canScheduleRemediation(run: Run, policy: PolicyConfig): boolean {
  if (policy.remediation?.enabled === false) {
    return false;
  }

  const maxCycles = policy.remediation?.maxCycles ?? 3;
  return run.currentAttempt < maxCycles;
}
