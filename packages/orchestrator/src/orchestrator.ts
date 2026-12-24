import type {
  CollaborationSummary,
  EvidenceBundle,
  PolicyConfig,
  ReviewDecision,
  Run,
  Task
} from "@acp/contracts";
import { createTaskPlan } from "./task-planner.ts";
import { evaluateReviewGate } from "./review-gate.ts";
import { evaluateGitHubCheckGate } from "./github-check-gate.ts";
import { resolveNextAction, type NextAction } from "./next-action-resolver.ts";
import { resolveActionWithRemediationPolicy } from "./remediation-policy.ts";
import { apply_risk_autonomy } from "./autonomy-resolver.ts";
import { remediation_cycle_limit_for_tier, resolve_task_risk_tier } from "./risk-policy.ts";
import {
  apply_non_progress_action,
  detect_non_progress,
  empty_collaboration_summary
} from "./collaboration-loop.ts";
import { normalize_findings } from "./findings.ts";

export interface OrchestratorDecision {
  taskPlan: ReturnType<typeof createTaskPlan>;
  reviewGate: ReturnType<typeof evaluateReviewGate>;
  githubCheckGate: ReturnType<typeof evaluateGitHubCheckGate>;
  nextAction: ReturnType<typeof resolveNextAction>;
  rawNextAction: ReturnType<typeof resolveNextAction>;
  risk_tier: ReturnType<typeof resolve_task_risk_tier>;
  autonomy_reason?: string;
  findings: ReturnType<typeof normalize_findings>;
  non_progress: boolean;
  identical_blocking_streak: number;
  blocking_fingerprint: string;
}

/** GitHub checks only gate completion. Requested changes go to the worker straight away. */
function resolveGatedAction(
  action: NextAction,
  checks: ReturnType<typeof evaluateGitHubCheckGate>
): NextAction {
  if (action !== "complete" || checks.allowed) {
    return action;
  }

  return checks.pending ? "await_checks" : "escalate";
}

export function orchestrateRun(
  task: Task,
  run: Run,
  evidenceBundle: EvidenceBundle,
  reviewDecision: ReviewDecision,
  policy: PolicyConfig,
  collaboration?: CollaborationSummary
): OrchestratorDecision {
  const taskPlan = createTaskPlan(task);
  const reviewGate = evaluateReviewGate(evidenceBundle, reviewDecision, policy);
  const githubCheckGate = evaluateGitHubCheckGate(run, policy);
  const rawNextAction = resolveGatedAction(
    reviewGate.allowed ? resolveNextAction(reviewDecision, policy) : "escalate",
    githubCheckGate
  );

  const risk_tier = resolve_task_risk_tier(task, policy);
  const tier_cycle_limit = remediation_cycle_limit_for_tier(risk_tier, policy);
  const policy_for_remediation =
    tier_cycle_limit === undefined
      ? policy
      : {
          ...policy,
          remediation: {
            enabled: policy.remediation?.enabled ?? true,
            maxCycles: Math.min(policy.remediation?.maxCycles ?? tier_cycle_limit, tier_cycle_limit),
            requireExplicitBlockingIssues: policy.remediation?.requireExplicitBlockingIssues ?? true,
            commentStyle: policy.remediation?.commentStyle
          }
        };

  const remediated_action = resolveActionWithRemediationPolicy(
    rawNextAction,
    run,
    policy_for_remediation
  );
  const autonomy = apply_risk_autonomy(remediated_action, task, reviewDecision, policy);
  const progress = detect_non_progress(
    collaboration ?? empty_collaboration_summary(),
    reviewDecision,
    policy
  );
  const nextAction = apply_non_progress_action(autonomy.next_action, progress.non_progress);
  const findings = normalize_findings(reviewDecision);

  return {
    taskPlan,
    reviewGate,
    githubCheckGate,
    nextAction,
    rawNextAction,
    risk_tier: autonomy.risk_tier,
    autonomy_reason: progress.non_progress
      ? `Non-progress detected: identical blocking fingerprint repeated ${progress.identical_blocking_streak} times.`
      : (!reviewGate.allowed ? reviewGate.reason : undefined) ??
        (rawNextAction === "await_checks" || rawNextAction === "escalate" ? githubCheckGate.reason : undefined) ??
        autonomy.reason,
    findings,
    non_progress: progress.non_progress,
    identical_blocking_streak: progress.identical_blocking_streak,
    blocking_fingerprint: progress.fingerprint
  };
}
