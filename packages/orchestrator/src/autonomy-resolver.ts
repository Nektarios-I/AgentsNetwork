import type { PolicyConfig, ReviewDecision, Task } from "@acp/contracts";
import type { NextAction } from "./next-action-resolver.ts";
import {
  allows_auto_complete_for_tier,
  passes_auto_approval_thresholds,
  requires_human_approval_for_tier,
  resolve_task_risk_tier
} from "./risk-policy.ts";

export interface AutonomyResolution {
  next_action: NextAction;
  risk_tier: ReturnType<typeof resolve_task_risk_tier>;
  reason?: string;
}

export function apply_risk_autonomy(
  next_action: NextAction,
  task: Task,
  review_decision: ReviewDecision,
  policy: PolicyConfig
): AutonomyResolution {
  const risk_tier = resolve_task_risk_tier(task, policy);

  if (next_action === "complete") {
    if (requires_human_approval_for_tier(risk_tier, policy) || !allows_auto_complete_for_tier(risk_tier, policy)) {
      return {
        next_action: "await_approval",
        risk_tier,
        reason: `risk_tier "${risk_tier}" requires human approval before completion.`
      };
    }

    const thresholds = passes_auto_approval_thresholds(review_decision, policy);
    if (!thresholds.ok) {
      return {
        next_action: "await_approval",
        risk_tier,
        reason: thresholds.reason
      };
    }
  }

  if (next_action === "escalate") {
    return {
      next_action: "await_human",
      risk_tier,
      reason: "Structured human interrupt preferred over terminal escalate."
    };
  }

  return { next_action, risk_tier };
}
