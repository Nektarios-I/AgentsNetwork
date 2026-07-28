import type {
  EvidenceBundle,
  PolicyConfig,
  ProviderUsageSnippet,
  ReviewDecision,
  ReviewRequest
} from "@acp/contracts";
import { snippet_from_provider_payload } from "@acp/contracts";
import { buildReviewerPrompt } from "./prompt-builder.ts";
import { parseReviewerResponse } from "./response-parser.ts";

export interface PerplexityReviewerConfig {
  apiKey: string;
  baseUrl?: string;
  model?: string;
}

export interface ReviewOutcome {
  decision: ReviewDecision;
  usage?: ProviderUsageSnippet;
}

export class PerplexityReviewer {
  private readonly config: PerplexityReviewerConfig;

  constructor(config: PerplexityReviewerConfig) {
    this.config = config;
  }

  buildPrompt(request: ReviewRequest, evidence: EvidenceBundle, policy: PolicyConfig): string {
    return buildReviewerPrompt({ request, evidence, policy });
  }

  async review(
    request: ReviewRequest,
    evidence: EvidenceBundle,
    policy: PolicyConfig
  ): Promise<ReviewOutcome> {
    const prompt = this.buildPrompt(request, evidence, policy);
    const response = await fetch(`${this.config.baseUrl ?? "https://api.perplexity.ai"}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: this.config.model ?? "sonar",
        messages: [
          { role: "system", content: "Return a structured review decision." },
          { role: "user", content: prompt }
        ]
      })
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Perplexity review request failed (${response.status}): ${errorBody}`);
    }

    const payload = await response.json();
    const content =
      (payload as { choices?: Array<{ message?: { content?: string } }> }).choices?.[0]?.message?.content ??
      (payload as { output?: unknown }).output ??
      payload;

    const usage = snippet_from_provider_payload(payload);
    if (usage && !usage.model) {
      usage.model = this.config.model ?? "sonar";
    }

    return {
      decision: parseReviewerResponse(content),
      usage
    };
  }
}
