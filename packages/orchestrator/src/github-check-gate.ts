import type { PolicyConfig, Run } from "@acp/contracts";
import type { ReviewGateResult } from "./review-gate.ts";

const failingConclusions = new Set(["failure", "cancelled", "timed_out", "action_required"]);

export function evaluateGitHubCheckGate(run: Run, policy: PolicyConfig): ReviewGateResult {
  const validation = policy.validation;
  if (!validation?.requireChecksSummary && !validation?.blockOnFailedGitHubChecks) {
    return { allowed: true };
  }

  const check = run.metadata?.githubCheckRun as
    | {
        name?: string;
        conclusion?: string;
      }
    | undefined;

  if (!check) {
    if (validation?.requireChecksSummary) {
      return {
        allowed: false,
        reason: "Policy requires GitHub checks summary but none is recorded on the run."
      };
    }

    return { allowed: true };
  }

  if (validation?.blockOnFailedGitHubChecks && failingConclusions.has(check.conclusion ?? "")) {
    return {
      allowed: false,
      reason: `GitHub check "${check.name ?? "unknown"}" concluded with ${check.conclusion}.`
    };
  }

  return { allowed: true };
}
