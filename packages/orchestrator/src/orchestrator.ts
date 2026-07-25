import type { EvidenceBundle, PolicyConfig, ReviewDecision, Run, Task } from "@acp/contracts";
import { createTaskPlan } from "./task-planner.ts";
import { evaluateReviewGate } from "./review-gate.ts";
import { evaluateGitHubCheckGate } from "./github-check-gate.ts";
import { resolveNextAction } from "./next-action-resolver.ts";
import { resolveActionWithRemediationPolicy } from "./remediation-policy.ts";
import { apply_risk_autonomy } from "./autonomy-resolver.ts";
import { remediation_cycle_limit_for_tier, resolve_task_risk_tier } from "./risk-policy.ts";

export interface OrchestratorDecision {
  taskPlan: ReturnType<typeof createTaskPlan>;
  reviewGate: ReturnType<typeof evaluateReviewGate>;
  githubCheckGate: ReturnType<typeof evaluateGitHubCheckGate>;
  nextAction: ReturnType<typeof resolveNextAction>;
  rawNextAction: ReturnType<typeof resolveNextAction>;
  risk_tier: ReturnType<typeof resolve_task_risk_tier>;
  autonomy_reason?: string;
}

export function orchestrateRun(
  task: Task,
  run: Run,
  evidenceBundle: EvidenceBundle,
  reviewDecision: ReviewDecision,
  policy: PolicyConfig
): OrchestratorDecision {
  const taskPlan = createTaskPlan(task);
  const reviewGate = evaluateReviewGate(evidenceBundle, reviewDecision, policy);
  const githubCheckGate = evaluateGitHubCheckGate(run, policy);
  const gatesAllowApproval = reviewGate.allowed && githubCheckGate.allowed;
  const rawNextAction = gatesAllowApproval ? resolveNextAction(reviewDecision, policy) : "escalate";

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

  return {
    taskPlan,
    reviewGate,
    githubCheckGate,
    nextAction: autonomy.next_action,
    rawNextAction,
    risk_tier: autonomy.risk_tier,
    autonomy_reason: autonomy.reason
  };
}
