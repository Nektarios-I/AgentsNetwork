import { describe, expect, it } from "vitest";
import {
  PolicyConfigSchema,
  TaskSchema,
  build_usage_record,
  empty_usage_aggregate
} from "../../packages/contracts/src/index.ts";
import {
  apply_budget_action,
  evaluate_budget,
  resolve_effective_budget_policy
} from "../../packages/orchestrator/src/budget-policy.ts";
import { createReviewerFromConfig } from "../../packages/reviewer-perplexity/src/reviewer-factory.ts";

const policy = PolicyConfigSchema.parse({
  id: "strict-review-policy",
  review: {
    requireStructuredVerdict: true,
    minEvidenceLevel: "partial",
    allowApproveWithNotes: true,
    autoApproveMaxSeverity: "low",
    blockOnSeverities: [],
    blockOnVerdicts: ["reject"]
  },
  budget: {
    enabled: true,
    max_reviewer_calls_per_run: 1,
    max_requests_per_run: 2,
    warn_ratio: 0.5,
    on_exhaustion: "await_human"
  },
  actions: { onApprove: "complete", onEscalate: "await_human" }
});

describe("autonomy m3 usage and budget", () => {
  it("records unavailable stub usage without inventing tokens", async () => {
    const reviewer = createReviewerFromConfig({ mode: "stub" });
    const outcome = await reviewer.review(
      {
        id: "review-1",
        taskId: "t1",
        runId: "r1",
        policyProfile: "strict-review-policy",
        evidenceBundleId: "e1",
        summary: "review",
        createdAt: new Date().toISOString()
      },
      {
        id: "e1",
        runId: "r1",
        taskId: "t1",
        adapterId: "copilot-pr",
        level: "partial",
        metadata: {},
        diffs: [],
        logs: [],
        testResults: [],
        artifacts: [],
        references: [],
        collectedAt: new Date().toISOString(),
        completeness: { required: [], present: [], missing: [] }
      },
      policy
    );

    expect(outcome.decision.verdict).toBeTruthy();
    expect(outcome.usage?.source).toBe("unavailable");
    expect(outcome.usage?.total_tokens).toBeUndefined();

    const record = build_usage_record({
      provider: "perplexity",
      tool: "reviewer",
      task_id: "t1",
      run_id: "r1",
      snippet: outcome.usage
    });
    expect(record.source).toBe("unavailable");
    expect(record.cost_usd).toBeUndefined();
  });

  it("labels locally estimated usage when task metadata provides it", async () => {
    const reviewer = createReviewerFromConfig({ mode: "stub" });
    const outcome = await reviewer.review(
      {
        id: "review-2",
        taskId: "t1",
        runId: "r1",
        policyProfile: "strict-review-policy",
        evidenceBundleId: "e1",
        summary: "review",
        createdAt: new Date().toISOString()
      },
      {
        id: "e1",
        runId: "r1",
        taskId: "t1",
        adapterId: "copilot-pr",
        level: "partial",
        metadata: {},
        diffs: [],
        logs: [],
        testResults: [],
        artifacts: [],
        references: [],
        collectedAt: new Date().toISOString(),
        completeness: { required: [], present: [], missing: [] }
      },
      policy,
      {
        attempt: 0,
        taskMetadata: {
          simulated_usage: {
            source: "locally_estimated",
            total_tokens: 99,
            estimation_confidence: "low",
            notes: "test fixture estimate"
          }
        }
      }
    );

    expect(outcome.usage?.source).toBe("locally_estimated");
    expect(outcome.usage?.total_tokens).toBe(99);
  });

  it("hard-stops on exhausted reviewer budget", () => {
    const task = TaskSchema.parse({
      id: "t1",
      objective: "budget stop",
      targetRepository: { owner: "o", name: "r" },
      workerAdapterId: "copilot-pr",
      policyProfile: "strict-review-policy"
    });
    const budget = resolve_effective_budget_policy(policy, task);
    const status = evaluate_budget({
      policy: budget,
      aggregate: { ...empty_usage_aggregate("r1", "t1"), request_count: 1 },
      reviewer_call_count: 1,
      pending_reviewer_call: true
    });
    expect(status.state).toBe("exhausted");
    expect(apply_budget_action("remediate", status, budget)).toBe("await_human");
  });
});
