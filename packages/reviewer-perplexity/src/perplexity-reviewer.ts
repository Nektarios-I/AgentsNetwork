import type { EvidenceBundle, PolicyConfig, ReviewDecision, ReviewRequest } from "@acp/contracts";
import { buildReviewerPrompt } from "./prompt-builder";
import { parseReviewerResponse } from "./response-parser";

export interface PerplexityReviewerConfig {
  apiKey: string;
  baseUrl?: string;
  model?: string;
}

export class PerplexityReviewer {
  constructor(private readonly config: PerplexityReviewerConfig) {}

  buildPrompt(request: ReviewRequest, evidence: EvidenceBundle, policy: PolicyConfig): string {
    return buildReviewerPrompt({ request, evidence, policy });
  }

  async review(request: ReviewRequest, evidence: EvidenceBundle, policy: PolicyConfig): Promise<ReviewDecision> {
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

    const payload = await response.json();
    return parseReviewerResponse((payload as { output?: unknown }).output ?? payload);
  }
}
