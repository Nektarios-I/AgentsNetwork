import type {
  EvidenceBundle,
  PolicyConfig,
  ProviderUsageSnippet,
  ReviewDecision,
  ReviewRequest
} from "@acp/contracts";
import { ReviewerVerdictSchema } from "@acp/contracts";
import { z } from "zod";
import { REVIEWER_INSTRUCTIONS, buildReviewerPrompt } from "./prompt-builder.ts";
import { parseReviewerResponse, toReviewDecision } from "./response-parser.ts";
import { normalizeDecision } from "./verdict-normalizer.ts";

const DEFAULT_MODEL = "sonar";
const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_ATTEMPTS = 2;
const MAX_OUTPUT_TOKENS = 8_000;

export interface PerplexityReviewerConfig {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
}

export interface ReviewOutcome {
  decision: ReviewDecision;
  usage?: ProviderUsageSnippet;
  /** Paid calls made for this decision. */
  request_count?: number;
  /** The provider was busy or did not answer; the same review may succeed later. */
  temporary?: boolean;
}

export interface ReviewOptions {
  /** Runs before each paid request. What it throws ends the review. */
  before_request?: () => Promise<void>;
}

class ProviderRequestError extends Error {
  readonly temporary: boolean;
  /** The provider refused the request, so it was not billed. */
  readonly refused: boolean;

  constructor(message: string, kind: { temporary: boolean; refused: boolean }, cause?: unknown) {
    super(message, { cause });
    this.name = "ProviderRequestError";
    this.temporary = kind.temporary;
    this.refused = kind.refused;
  }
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

function addUsage(total: ProviderUsageSnippet | undefined, response: AgentResponse, model: string): ProviderUsageSnippet {
  const usage = response.usage;
  if (!usage) {
    return (
      total ?? { source: "unavailable", estimation_confidence: "none", notes: "Provider response did not include usage." }
    );
  }

  const add = (left: number | undefined, right: number | null | undefined): number | undefined =>
    right === undefined || right === null ? left : (left ?? 0) + right;

  return {
    source: "provider_reported",
    estimation_confidence: "high",
    model: response.model ?? model,
    input_tokens: add(total?.input_tokens, usage.input_tokens),
    output_tokens: add(total?.output_tokens, usage.output_tokens),
    total_tokens: add(total?.total_tokens, usage.total_tokens),
    cost_usd: add(total?.cost_usd, usage.cost?.total_cost)
  };
}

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

  /** A review that cannot be obtained becomes a question for a person, not an error. */
  async review(
    request: ReviewRequest,
    evidence: EvidenceBundle,
    policy: PolicyConfig,
    options: ReviewOptions = {}
  ): Promise<ReviewOutcome> {
    const prompt = this.buildPrompt(request, evidence, policy);
    const evidence_refs = [request.evidenceBundleId, ...evidence.references];
    let usage: ProviderUsageSnippet | undefined;
    let request_count = 0;
    let problem = "";
    let temporary = false;
    let stopped: unknown;

    try {
      while (request_count < MAX_ATTEMPTS) {
        const correction = problem ? `\n\nYour previous answer was not usable: ${problem}\nAnswer again as specified.` : "";
        try {
          await options.before_request?.();
        } catch (error) {
          stopped = error;
          throw error;
        }
        request_count += 1;
        const response = await this.send(prompt + correction);
        usage = addUsage(usage, response, this.model);

        if (response.status && response.status !== "completed") {
          problem = `the response ended with status "${response.status}". ${response.error?.message ?? ""}`.trim();
          continue;
        }

        const text = response.output
          .filter((item) => item.type === "message")
          .flatMap((item) => item.content ?? [])
          .filter((part) => part.type === "output_text")
          .map((part) => part.text ?? "")
          .join("");
        const parsed = parseReviewerResponse(text);
        if (parsed.ok) {
          return { decision: toReviewDecision(parsed.verdict, evidence_refs), usage, request_count };
        }
        problem = parsed.problem;
      }

      problem = `The reviewer gave no valid verdict in ${MAX_ATTEMPTS} attempts: ${problem}`;
    } catch (error) {
      if (error === stopped) {
        throw error;
      }
      problem = error instanceof Error ? error.message : String(error);
      if (error instanceof ProviderRequestError) {
        temporary = error.temporary;
        request_count -= error.refused ? 1 : 0;
      }
    }

    return {
      temporary,
      decision: normalizeDecision({
        verdict: "escalate",
        severity: "high",
        confidence: "low",
        summary: `Live Perplexity review failed: ${problem}`,
        reasons: [problem],
        needsRemediation: false,
        shouldEscalate: true,
        evidenceReferences: evidence_refs
      }),
      usage: usage ?? {
        source: "unavailable",
        estimation_confidence: "none",
        notes: "Review failed before usage could be captured."
      },
      request_count
    };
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
