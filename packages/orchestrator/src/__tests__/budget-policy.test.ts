import { describe, expect, it } from "vitest";
import {
  BudgetPolicySchema,
  PolicyConfigSchema,
  TaskSchema,
  empty_usage_aggregate
} from "@acp/contracts";
import {
  apply_budget_action,
  compute_task_submit_fingerprint,
  evaluate_budget,
  resolve_effective_budget_policy
} from "../budget-policy.ts";

const base_policy = PolicyConfigSchema.parse({
  id: "p",
  review: {
    requireStructuredVerdict: true,
    minEvidenceLevel: "partial",
    allowApproveWithNotes: true,
    autoApproveMaxSeverity: "low",
    blockOnSeverities: [],
    blockOnVerdicts: []
  },
  budget: {
    enabled: true,
    max_reviewer_calls_per_run: 2,
    max_requests_per_run: 5,
    max_tokens_per_run: 100,
    warn_ratio: 0.8,
    on_exhaustion: "await_human"
  },
  actions: {}
});

describe("budget policy", () => {
  it("emits warning before hard exhaustion", () => {
    const status = evaluate_budget({
      policy: BudgetPolicySchema.parse(base_policy.budget),
      aggregate: {
        ...empty_usage_aggregate("r1", "t1"),
        request_count: 4,
        total_tokens: 85
      },
      reviewer_call_count: 1
    });
    expect(status.state).toBe("warning");
  });

  it("hard-stops when reviewer call budget exhausted", () => {
    const policy = BudgetPolicySchema.parse(base_policy.budget);
    const status = evaluate_budget({
      policy,
      aggregate: { ...empty_usage_aggregate("r1"), request_count: 2 },
      reviewer_call_count: 2,
      pending_reviewer_call: true
    });
    expect(status.state).toBe("exhausted");
    expect(apply_budget_action("remediate", status, policy)).toBe("await_human");
  });

  it("marks token limits unavailable instead of inventing usage", () => {
    const status = evaluate_budget({
      policy: BudgetPolicySchema.parse({
        enabled: true,
        max_tokens_per_run: 50
      }),
      aggregate: empty_usage_aggregate("r1"),
      reviewer_call_count: 0
    });
    expect(status.state).toBe("unavailable_metrics");
    expect(status.usage.max_tokens_per_run).toBeUndefined();
  });

  it("allows task metadata to tighten but not raise caps", () => {
    const task = TaskSchema.parse({
      id: "t1",
      objective: "x",
      targetRepository: { owner: "o", name: "r" },
      workerAdapterId: "copilot-pr",
      policyProfile: "default-review-policy",
      metadata: {
        budget_overrides: {
          enabled: true,
          max_reviewer_calls_per_run: 1,
          max_tokens_per_run: 10_000
        }
      }
    });
    const effective = resolve_effective_budget_policy(base_policy, task);
    expect(effective.max_reviewer_calls_per_run).toBe(1);
    expect(effective.max_tokens_per_run).toBe(100);
  });

  it("computes stable submit fingerprints", () => {
    const task = TaskSchema.parse({
      id: "t1",
      objective: "Fix bug",
      targetRepository: { owner: "Acme", name: "Demo" },
      workerAdapterId: "copilot-pr",
      policyProfile: "default-review-policy",
      risk_tier: "medium"
    });
    const again = TaskSchema.parse({
      ...task,
      id: "t2",
      objective: "fix bug"
    });
    expect(compute_task_submit_fingerprint(task)).toBe(compute_task_submit_fingerprint(again));
  });
});
