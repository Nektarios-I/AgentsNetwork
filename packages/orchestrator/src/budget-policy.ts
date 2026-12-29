import { createHash } from "node:crypto";
import type {
  NextAction,
  BudgetPolicy,
  BudgetStatus,
  PolicyConfig,
  Task,
  UsageAggregate
} from "@acp/contracts";
import {
  BudgetPolicySchema,
  aggregate_usage_records,
  build_usage_record,
  count_reviewer_calls,
  empty_usage_aggregate,
  snippet_from_provider_payload
} from "@acp/contracts";

export {
  aggregate_usage_records,
  build_usage_record,
  count_reviewer_calls,
  empty_usage_aggregate,
  snippet_from_provider_payload
};

export function resolve_budget_policy(policy: PolicyConfig): BudgetPolicy {
  return BudgetPolicySchema.parse(policy.budget ?? {});
}

/** Task metadata may tighten (never raise) numeric budget caps. Each grant of the user allows the same amount again. */
export function resolve_effective_budget_policy(
  policy: PolicyConfig,
  task?: Task,
  grants = 0
): BudgetPolicy {
  const base = resolve_budget_policy(policy);
  const overrides = (task?.metadata?.budget_overrides ?? {}) as Partial<BudgetPolicy>;

  const tighten = (
    policy_value: number | undefined,
    override_value: number | undefined
  ): number | undefined => {
    if (policy_value === undefined) {
      return override_value;
    }
    if (override_value === undefined) {
      return policy_value;
    }
    return Math.min(policy_value, override_value);
  };

  const allow = (value: number | undefined): number | undefined =>
    value === undefined ? undefined : value * (1 + grants);

  return BudgetPolicySchema.parse({
    ...base,
    enabled: base.enabled || Boolean(overrides.enabled),
    max_requests_per_run: allow(tighten(base.max_requests_per_run, overrides.max_requests_per_run)),
    max_reviewer_calls_per_run: allow(
      tighten(base.max_reviewer_calls_per_run, overrides.max_reviewer_calls_per_run)
    ),
    max_tokens_per_run: allow(tighten(base.max_tokens_per_run, overrides.max_tokens_per_run)),
    max_cost_usd_per_run: allow(tighten(base.max_cost_usd_per_run, overrides.max_cost_usd_per_run)),
    max_context_chars: allow(tighten(base.max_context_chars, overrides.max_context_chars)),
    warn_ratio: overrides.warn_ratio ?? base.warn_ratio,
    on_exhaustion: overrides.on_exhaustion ?? base.on_exhaustion,
    dedupe_identical_task_submits:
      overrides.dedupe_identical_task_submits ?? base.dedupe_identical_task_submits
  });
}

export function evaluate_budget(input: {
  policy: BudgetPolicy;
  aggregate: UsageAggregate;
  reviewer_call_count: number;
  context_chars?: number;
  pending_reviewer_call?: boolean;
  /** The paid calls about to be made. They may use up a limit, but not exceed it. */
  pending?: { requests: number; reviewer_calls: number; cost_usd: number };
}): BudgetStatus {
  const { policy, aggregate } = input;
  if (!policy.enabled) {
    return {
      enabled: false,
      state: "ok",
      reasons: [],
      limits: {},
      usage: {}
    };
  }

  const limits: Record<string, number> = {};
  const usage: Record<string, number> = {};
  const reasons: string[] = [];
  let state: BudgetStatus["state"] = "ok";
  let active_limit: string | undefined;
  let pause_reason: string | undefined;

  const pending =
    input.pending ?? (input.pending_reviewer_call ? { requests: 1, reviewer_calls: 1, cost_usd: 0 } : undefined);

  const consider = (
    key: string,
    limit: number | undefined,
    current: number | undefined,
    label: string,
    planned = 0
  ): void => {
    if (limit === undefined) {
      return;
    }
    limits[key] = limit;
    if (current === undefined) {
      if (state === "ok") {
        state = "unavailable_metrics";
      }
      reasons.push(`${label} limit configured but usage metric unavailable.`);
      return;
    }
    usage[key] = current;
    const warn_at = limit * policy.warn_ratio;
    if (pending ? current + planned > limit : current >= limit) {
      state = "exhausted";
      active_limit = key;
      pause_reason = pending
        ? `${label} budget does not allow the next step (used ${current}, next ${planned}, limit ${limit}).`
        : `${label} budget exhausted (${current}/${limit}).`;
      reasons.push(pause_reason);
    } else if (current >= warn_at && state !== "exhausted") {
      if (state !== "unavailable_metrics") {
        state = "warning";
      }
      reasons.push(`${label} approaching budget (${current}/${limit}).`);
    }
  };

  consider(
    "max_requests_per_run",
    policy.max_requests_per_run,
    aggregate.request_count,
    "Request",
    pending?.requests
  );
  consider(
    "max_reviewer_calls_per_run",
    policy.max_reviewer_calls_per_run,
    input.reviewer_call_count,
    "Reviewer call",
    pending?.reviewer_calls
  );
  consider("max_tokens_per_run", policy.max_tokens_per_run, aggregate.total_tokens, "Token");
  consider("max_cost_usd_per_run", policy.max_cost_usd_per_run, aggregate.request_count === 0 ? 0 : aggregate.cost_usd, "Cost USD", pending?.cost_usd);
  consider("max_context_chars", policy.max_context_chars, input.context_chars, "Context size");

  return {
    enabled: true,
    state,
    reasons,
    limits,
    usage,
    active_limit,
    pause_reason
  };
}

/** A limit only stops actions that lead to more paid work. A finished review keeps its result. */
export function apply_budget_action(
  next_action: NextAction,
  status: BudgetStatus,
  policy: BudgetPolicy
): NextAction {
  if (status.state !== "exhausted" || (next_action !== "remediate" && next_action !== "retry")) {
    return next_action;
  }
  if (policy.on_exhaustion === "cancel" || policy.on_exhaustion === "escalate") {
    return policy.on_exhaustion;
  }
  return "await_human";
}

export function compute_task_submit_fingerprint(task: Task): string {
  const material = JSON.stringify({
    objective: task.objective.trim().toLowerCase(),
    owner: task.targetRepository.owner.toLowerCase(),
    name: task.targetRepository.name.toLowerCase(),
    ref: task.targetRepository.ref ?? "",
    adapter: task.workerAdapterId,
    policy: task.policyProfile,
    risk_tier: task.risk_tier ?? "",
    instructions: task.instructions?.trim() ?? ""
  });
  return createHash("sha256").update(material).digest("hex");
}

export function measure_context_chars(parts: Array<string | undefined>): number {
  return parts.filter(Boolean).join("\n").length;
}
