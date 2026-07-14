import type { EvidenceBundle, PolicyConfig, ReviewDecision, Run, Task } from "@acp/contracts";
import { createTaskPlan } from "./task-planner.ts";
import { evaluateReviewGate } from "./review-gate.ts";
import { resolveNextAction } from "./next-action-resolver.ts";
import { resolveActionWithRemediationPolicy } from "./remediation-policy.ts";

export interface OrchestratorDecision {
  taskPlan: ReturnType<typeof createTaskPlan>;
  reviewGate: ReturnType<typeof evaluateReviewGate>;
  nextAction: ReturnType<typeof resolveNextAction>;
  rawNextAction: ReturnType<typeof resolveNextAction>;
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
  const rawNextAction = reviewGate.allowed ? resolveNextAction(reviewDecision, policy) : "escalate";
  const nextAction = resolveActionWithRemediationPolicy(rawNextAction, run, policy);

  return {
    taskPlan,
    reviewGate,
    nextAction,
    rawNextAction
  };
}
