import type { EvidenceBundle, PolicyConfig, ProviderUsageSnippet, ReviewDecision, ReviewRequest } from "@acp/contracts";
import { PerplexityReviewer } from "./perplexity-reviewer.ts";
import type { ReviewOptions, ReviewOutcome } from "./structured-review.ts";
import { normalizeDecision } from "./verdict-normalizer.ts";

export type { ReviewOutcome };

export interface ReviewerFactoryInput {
  mode: "live" | "stub";
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  timeoutMs?: number;
}

export interface StubReviewContext extends ReviewOptions {
  attempt: number;
  taskMetadata?: Record<string, unknown>;
}

export interface ReviewerHandle {
  mode: "live" | "stub";
  review(
    request: ReviewRequest,
    evidence: EvidenceBundle,
    policy: PolicyConfig,
    context?: StubReviewContext
  ): Promise<ReviewOutcome>;
}

export function createStubReviewDecision(
  request: ReviewRequest,
  evidence: EvidenceBundle,
  reason: string
): ReviewDecision {
  return normalizeDecision({
    verdict: "approve_with_notes",
    severity: "none",
    confidence: "medium",
    summary: reason,
    reasons: [reason],
    needsRemediation: false,
    shouldEscalate: false,
    evidenceReferences: [request.evidenceBundleId, ...evidence.references]
  });
}

export function resolveStubReviewDecision(
  request: ReviewRequest,
  evidence: EvidenceBundle,
  context: StubReviewContext
): ReviewDecision {
  const taskMetadata = context.taskMetadata ?? {};
  const envVerdict = process.env.ACP_STUB_REVIEWER_VERDICT?.trim();

  if (taskMetadata.reviewSimulation === "remediate-once" && context.attempt === 0) {
    return normalizeDecision({
      verdict: "request_changes",
      severity: "medium",
      confidence: "high",
      summary: "Stub reviewer: simulated blocking issue for remediation cycle",
      reasons: ["Simulated missing test coverage"],
      blockingIssues: ["Add unit tests for the changed module"],
      recommendedActions: ["Run pnpm test and attach results"],
      needsRemediation: true,
      shouldEscalate: false,
      evidenceReferences: [request.evidenceBundleId, ...evidence.references]
    });
  }

  if (envVerdict === "request_changes") {
    return normalizeDecision({
      verdict: "request_changes",
      severity: "medium",
      confidence: "high",
      summary: "Stub reviewer forced request_changes via ACP_STUB_REVIEWER_VERDICT",
      reasons: ["Forced stub remediation"],
      blockingIssues: ["Address reviewer feedback"],
      needsRemediation: true,
      shouldEscalate: false,
      evidenceReferences: [request.evidenceBundleId, ...evidence.references]
    });
  }

  return createStubReviewDecision(
    request,
    evidence,
    "Stub reviewer active — set ACP_PERPLEXITY_API_KEY in .env for live Perplexity review."
  );
}

function stub_usage(context?: StubReviewContext): ProviderUsageSnippet {
  const simulated = context?.taskMetadata?.simulated_usage as ProviderUsageSnippet | undefined;
  if (simulated && typeof simulated === "object") {
    return {
      ...simulated,
      source: simulated.source ?? "locally_estimated",
      estimation_confidence: simulated.estimation_confidence ?? "low",
      notes: simulated.notes ?? "Stub reviewer simulated_usage from task metadata."
    };
  }
  return {
    source: "unavailable",
    estimation_confidence: "none",
    notes: "Stub reviewer does not invent token or cost numbers."
  };
}

export function createReviewerFromConfig(config: ReviewerFactoryInput): ReviewerHandle {
  if (config.mode === "live" && config.apiKey) {
    const reviewer = new PerplexityReviewer({
      apiKey: config.apiKey,
      baseUrl: config.baseUrl,
      model: config.model,
      timeoutMs: config.timeoutMs
    });

    return {
      mode: "live",
      review: (request, evidence, policy, context) =>
        reviewer.review(request, evidence, policy, { before_request: context?.before_request })
    };
  }

  return {
    mode: "stub",
    review: async (request, evidence, _policy, context) => ({
      decision: resolveStubReviewDecision(request, evidence, context ?? { attempt: 0 }),
      usage: stub_usage(context)
    })
  };
}
