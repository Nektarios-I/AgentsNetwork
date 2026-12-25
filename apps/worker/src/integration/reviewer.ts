import type { PerplexityIntegrationConfig } from "@acp/config-loader";
import type { EvidenceBundle, PolicyConfig, ReviewRequest, Task } from "@acp/contracts";
import {
  createReviewerFromConfig,
  type ReviewerHandle,
  type ReviewOutcome
} from "@acp/reviewer-perplexity";

export function createReviewerFromIntegration(config: PerplexityIntegrationConfig): ReviewerHandle {
  return createReviewerFromConfig({
    mode: config.mode,
    apiKey: config.apiKey,
    model: config.model,
    baseUrl: config.baseUrl,
    timeoutMs: config.timeoutMs
  });
}

export async function runReview(
  reviewer: ReviewerHandle,
  request: ReviewRequest,
  evidence: EvidenceBundle,
  policy: PolicyConfig,
  context?: { attempt: number; task: Task; before_request?: () => Promise<void> }
): Promise<ReviewOutcome> {
  return reviewer.review(request, evidence, policy, {
    attempt: context?.attempt ?? 0,
    taskMetadata: context?.task.metadata,
    before_request: context?.before_request
  });
}
