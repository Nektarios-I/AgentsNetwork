import {
  RiskPolicySchema,
  compare_risk_tier,
  is_risk_tier_below_floor,
  type PolicyConfig,
  type ReviewDecision,
  type RiskPolicy,
  type RiskTier,
  type Task
} from "@acp/contracts";

const CONFIDENCE_RANK = { low: 0, medium: 1, high: 2 } as const;
const SEVERITY_RANK = { none: 0, low: 1, medium: 2, high: 3, critical: 4 } as const;

export function resolve_risk_policy(policy: PolicyConfig): RiskPolicy {
  return RiskPolicySchema.parse(policy.risk ?? {});
}

export function resolve_task_risk_tier(task: Task, policy: PolicyConfig): RiskTier {
  const risk_policy = resolve_risk_policy(policy);
  return task.risk_tier ?? risk_policy.default_tier;
}

export function validate_task_risk_tier(
  task: Task,
  policy: PolicyConfig
): { ok: true; risk_tier: RiskTier } | { ok: false; reason: string } {
  const risk_policy = resolve_risk_policy(policy);
  const risk_tier = task.risk_tier ?? risk_policy.default_tier;

  if (
    is_risk_tier_below_floor(risk_tier, risk_policy.floor_tier) &&
    !task.risk_override_approval_id
  ) {
    return {
      ok: false,
      reason: `risk_tier "${risk_tier}" is below policy floor "${risk_policy.floor_tier}" and no risk_override_approval_id was provided.`
    };
  }

  return { ok: true, risk_tier };
}

export function requires_human_approval_for_tier(risk_tier: RiskTier, policy: PolicyConfig): boolean {
  const risk_policy = resolve_risk_policy(policy);
  return risk_policy.autonomy[risk_tier].require_human_approval === true;
}

export function allows_auto_complete_for_tier(risk_tier: RiskTier, policy: PolicyConfig): boolean {
  const risk_policy = resolve_risk_policy(policy);
  return risk_policy.autonomy[risk_tier].auto_complete !== false;
}

export function passes_auto_approval_thresholds(
  decision: ReviewDecision,
  policy: PolicyConfig
): { ok: boolean; reason?: string } {
  const max_severity = policy.review.autoApproveMaxSeverity;
  if (SEVERITY_RANK[decision.severity] > SEVERITY_RANK[max_severity]) {
    return {
      ok: false,
      reason: `Review severity "${decision.severity}" exceeds autoApproveMaxSeverity "${max_severity}".`
    };
  }

  const minimum = policy.confidence?.minimumForAutoApproval;
  if (minimum && CONFIDENCE_RANK[decision.confidence] < CONFIDENCE_RANK[minimum]) {
    return {
      ok: false,
      reason: `Review confidence "${decision.confidence}" is below minimumForAutoApproval "${minimum}".`
    };
  }

  return { ok: true };
}

export function remediation_cycle_limit_for_tier(
  risk_tier: RiskTier,
  policy: PolicyConfig
): number | undefined {
  const risk_policy = resolve_risk_policy(policy);
  return risk_policy.autonomy[risk_tier].max_remediation_cycles;
}

export function risk_tier_at_least(left: RiskTier, right: RiskTier): boolean {
  return compare_risk_tier(left, right) >= 0;
}
