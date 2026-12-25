import type { EvidenceBundle, PolicyConfig, ProviderUsageSnippet, ReviewDecision, ReviewRequest } from "@acp/contracts";
import { buildReviewerPrompt } from "./prompt-builder.ts";
import { parseReviewerResponse, toReviewDecision } from "./response-parser.ts";
import { normalizeDecision } from "./verdict-normalizer.ts";

const MAX_ATTEMPTS = 2;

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

export class ProviderRequestError extends Error {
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

/** The provider's plan is used up. The review must be made after `until`; nobody has to be asked. */
export class ProviderPausedError extends Error {
  readonly until: string;

  constructor(message: string, until: string, cause?: unknown) {
    super(message, { cause });
    this.name = "ProviderPausedError";
    this.until = until;
  }
}

/** One provider: how to send a prompt and what came back. */
export interface ReviewModel {
  name: string;
  send(prompt: string): Promise<{ text: string; problem?: string; usage?: Partial<ProviderUsageSnippet> }>;
}

function add_usage(
  total: ProviderUsageSnippet | undefined,
  usage: Partial<ProviderUsageSnippet> | undefined
): ProviderUsageSnippet {
  if (!usage) {
    return (
      total ?? { source: "unavailable", estimation_confidence: "none", notes: "Provider response did not include usage." }
    );
  }

  const add = (left: number | undefined, right: number | undefined): number | undefined =>
    right === undefined ? left : (left ?? 0) + right;
  return {
    source: "provider_reported",
    estimation_confidence: "high",
    model: usage.model,
    input_tokens: add(total?.input_tokens, usage.input_tokens),
    output_tokens: add(total?.output_tokens, usage.output_tokens),
    cached_tokens: add(total?.cached_tokens, usage.cached_tokens),
    total_tokens: add(total?.total_tokens, usage.total_tokens),
    cost_usd: add(total?.cost_usd, usage.cost_usd),
    notes: usage.notes
  };
}

/** A review that cannot be obtained becomes a question for a person, not an error. */
export async function review_with(
  model: ReviewModel,
  request: ReviewRequest,
  evidence: EvidenceBundle,
  policy: PolicyConfig,
  options: ReviewOptions = {}
): Promise<ReviewOutcome> {
  const prompt = buildReviewerPrompt({ request, evidence, policy });
  const evidence_refs = [request.evidenceBundleId, ...evidence.references];
  let usage: ProviderUsageSnippet | undefined;
  let request_count = 0;
  let problem = "";
  let temporary = false;

  while (request_count < MAX_ATTEMPTS) {
    await options.before_request?.();
    request_count += 1;
    try {
      const correction = problem ? `\n\nYour previous answer was not usable: ${problem}\nAnswer again as specified.` : "";
      const answer = await model.send(prompt + correction);
      usage = add_usage(usage, answer.usage);
      const parsed = answer.problem ? { ok: false as const, problem: answer.problem } : parseReviewerResponse(answer.text);
      if (parsed.ok) {
        return { decision: toReviewDecision(parsed.verdict, evidence_refs), usage, request_count };
      }
      problem = parsed.problem;
      if (request_count === MAX_ATTEMPTS) {
        problem = `The reviewer gave no valid verdict in ${MAX_ATTEMPTS} attempts: ${problem}`;
      }
    } catch (error) {
      if (error instanceof ProviderPausedError) {
        throw error;
      }
      problem = error instanceof Error ? error.message : String(error);
      if (error instanceof ProviderRequestError) {
        temporary = error.temporary;
        request_count -= error.refused ? 1 : 0;
      }
      break;
    }
  }

  return {
    temporary,
    decision: normalizeDecision({
      verdict: "escalate",
      severity: "high",
      confidence: "low",
      summary: `Live ${model.name} review failed: ${problem}`,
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
