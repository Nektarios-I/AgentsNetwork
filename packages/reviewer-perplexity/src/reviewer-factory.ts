import type { EvidenceBundle, PolicyConfig, ReviewDecision, ReviewRequest } from "@acp/contracts";
import { PerplexityReviewer } from "./perplexity-reviewer.ts";
import { normalizeDecision } from "./verdict-normalizer.ts";

export interface ReviewerFactoryInput {
  mode: "live" | "stub";
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

export interface ReviewerHandle {
  mode: "live" | "stub";
  review(request: ReviewRequest, evidence: EvidenceBundle, policy: PolicyConfig): Promise<ReviewDecision>;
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

export function createReviewerFromConfig(config: ReviewerFactoryInput): ReviewerHandle {
  if (config.mode === "live" && config.apiKey) {
    const reviewer = new PerplexityReviewer({
      apiKey: config.apiKey,
      baseUrl: config.baseUrl,
      model: config.model
    });

    return {
      mode: "live",
      review: (request, evidence, policy) => reviewer.review(request, evidence, policy)
    };
  }

  return {
    mode: "stub",
    review: async (request, evidence) =>
      createStubReviewDecision(
        request,
        evidence,
        "Stub reviewer active — set ACP_PERPLEXITY_API_KEY in .env for live Perplexity review."
      )
  };
}
