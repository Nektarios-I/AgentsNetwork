import type { EvidenceBundle, PolicyConfig, ReviewDecision, Run, Task } from "@acp/contracts";
import { createTaskPlan } from "./task-planner";
import { evaluateReviewGate } from "./review-gate";
import { resolveNextAction } from "./next-action-resolver";

export interface OrchestratorDecision {
  taskPlan: ReturnType<typeof createTaskPlan>;
  reviewGate: ReturnType<typeof evaluateReviewGate>;
  nextAction: ReturnType<typeof resolveNextAction>;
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
  const nextAction = reviewGate.allowed ? resolveNextAction(reviewDecision) : "escalate";

  return {
    taskPlan,
    reviewGate,
    nextAction
  };
}
