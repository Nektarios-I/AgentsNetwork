import type { EvidenceBundle, PolicyConfig, ReviewRequest } from "@acp/contracts";
import { ReviewerVerdictSchema } from "@acp/contracts";
import { z } from "zod";
import { REVIEWER_INSTRUCTIONS, buildReviewerPrompt } from "./prompt-builder.ts";
import { ProviderRequestError, review_with, type ReviewOptions, type ReviewOutcome } from "./structured-review.ts";

const DEFAULT_MODEL = "sonar";
const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_OUTPUT_TOKENS = 8_000;

export interface PerplexityReviewerConfig {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
}

/** The parts of an Agent API response that are used here. */
const AgentResponseSchema = z.object({
  status: z.string().optional(),
  model: z.string().optional(),
  error: z.object({ message: z.string().optional() }).nullish(),
  output: z
    .array(
      z.object({
        type: z.string(),
        content: z.array(z.object({ type: z.string(), text: z.string().optional() })).nullish()
      })
    )
    .default([]),
  usage: z
    .object({
      input_tokens: z.number().optional(),
      output_tokens: z.number().optional(),
      total_tokens: z.number().optional(),
      cost: z.object({ total_cost: z.number().nullish() }).nullish()
    })
    .nullish()
});

type AgentResponse = z.infer<typeof AgentResponseSchema>;

export class PerplexityReviewer {
  private readonly config: PerplexityReviewerConfig;
  private readonly model: string;

  constructor(config: PerplexityReviewerConfig) {
    this.config = config;
    const model = config.model ?? DEFAULT_MODEL;
    // The Agent API names models as provider/model.
    this.model = model.includes("/") ? model : `perplexity/${model}`;
  }

  buildPrompt(request: ReviewRequest, evidence: EvidenceBundle, policy: PolicyConfig): string {
    return buildReviewerPrompt({ request, evidence, policy });
  }

  review(
    request: ReviewRequest,
    evidence: EvidenceBundle,
    policy: PolicyConfig,
    options?: ReviewOptions
  ): Promise<ReviewOutcome> {
    const model = {
      name: "Perplexity",
      send: async (prompt: string) => {
        const response = await this.send(prompt);
        const { usage } = response;
        return {
          problem:
            response.status && response.status !== "completed"
              ? `the response ended with status "${response.status}". ${response.error?.message ?? ""}`.trim()
              : undefined,
          text: response.output
            .filter((item) => item.type === "message")
            .flatMap((item) => item.content ?? [])
            .filter((part) => part.type === "output_text")
            .map((part) => part.text ?? "")
            .join(""),
          usage: usage
            ? {
                model: response.model ?? this.model,
                input_tokens: usage.input_tokens,
                output_tokens: usage.output_tokens,
                total_tokens: usage.total_tokens,
                cost_usd: usage.cost?.total_cost ?? undefined
              }
            : undefined
        };
      }
    };
    return review_with(model, request, evidence, policy, options);
  }

  private async send(input: string): Promise<AgentResponse> {
    const timeout_ms = this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    try {
      const response = await fetch(`${this.config.baseUrl ?? "https://api.perplexity.ai"}/v1/agent`, {
        method: "POST",
        signal: AbortSignal.timeout(timeout_ms),
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          "Content-Type": "application/json"
        },
        // No tools: a review must not send code to a web search.
        body: JSON.stringify({
          model: this.model,
          instructions: REVIEWER_INSTRUCTIONS,
          input,
          max_output_tokens: MAX_OUTPUT_TOKENS,
          store: false,
          response_format: {
            type: "json_schema",
            json_schema: { name: "review_verdict", schema: z.toJSONSchema(ReviewerVerdictSchema, { target: "draft-7" }) }
          }
        })
      });

      if (!response.ok) {
        const body = (await response.text()).slice(0, 500);
        throw new ProviderRequestError(`Perplexity review request failed (${response.status}): ${body}`, {
          temporary: response.status === 429 || response.status >= 500,
          refused: true
        });
      }

      return AgentResponseSchema.parse(await response.json());
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new ProviderRequestError(`Perplexity did not answer within ${timeout_ms} ms.`, { temporary: true, refused: false }, error);
      }
      if (error instanceof TypeError) {
        // fetch reports connection problems this way.
        throw new ProviderRequestError(`Perplexity could not be reached: ${error.message}`, { temporary: true, refused: false }, error);
      }
      throw error;
    }
  }
}
