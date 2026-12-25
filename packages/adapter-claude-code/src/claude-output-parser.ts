import type { AdapterUsage } from "@acp/adapter-sdk";

/** Why ACP ended the command itself. `resets_at` is a time in milliseconds. */
export interface StopReason {
  kind: "cancelled" | "time_limit" | "api_key" | "usage_credits";
  resets_at?: number;
}

export interface ClaudeExit {
  /** When the command ended, in milliseconds. */
  at: number;
  exit_code?: number;
  stopped?: StopReason;
  /** The end of what it wrote to stderr. */
  stderr: string;
}

/** Totals of a whole session. The cost is what the API would have charged, not a bill. */
export interface SessionTotals {
  input_tokens: number;
  output_tokens: number;
  cached_tokens: number;
  api_price_usd: number;
  model?: string;
}

export interface ClaudeOutcome {
  state: "completed" | "failed" | "cancelled" | "limit";
  summary: string;
  /** With "limit": when the plan can be used again. */
  until?: string;
  structured_output?: unknown;
  totals?: SessionTotals;
  denied_tools: string[];
}

interface RateLimitInfo {
  status?: string;
  resetsAt?: number;
  errorCode?: string;
  overageEnabled?: boolean;
  /** Not in the documentation, but sent by 2.1.302. */
  overageStatus?: string;
  isUsingOverage?: boolean;
}

interface ClaudeMessage {
  type?: string;
  subtype?: string;
  apiKeySource?: string;
  rate_limit_info?: RateLimitInfo;
  is_error?: boolean;
  result?: string;
  errors?: string[];
  structured_output?: unknown;
  total_cost_usd?: number;
  modelUsage?: Record<
    string,
    { inputTokens?: number; outputTokens?: number; cacheReadInputTokens?: number; cacheCreationInputTokens?: number }
  >;
  permission_denials?: Array<{ tool_name?: string }>;
}

const UNKNOWN_RESET_WAIT_MS = 30 * 60_000;

/** One line of `--output-format stream-json`. Anything else is ignored. */
export function parse_message(line: string): ClaudeMessage | undefined {
  try {
    const message: unknown = JSON.parse(line);
    return typeof message === "object" && message !== null ? (message as ClaudeMessage) : undefined;
  } catch {
    return undefined;
  }
}

/** Only the plan may pay. A session that would bill anything else must end at once. */
export function must_stop(message: ClaudeMessage): StopReason | undefined {
  if (message.subtype === "init" && message.apiKeySource && message.apiKeySource !== "none") {
    return { kind: "api_key" };
  }
  const info = message.rate_limit_info;
  const credits_follow = info?.overageEnabled || info?.overageStatus === "allowed";
  if (info?.isUsingOverage || (info?.status === "allowed_warning" && credits_follow)) {
    return { kind: "usage_credits", resets_at: info.resetsAt && info.resetsAt * 1000 };
  }
  return undefined;
}

export function has_started(output: string): boolean {
  return output.split("\n").some((line) => parse_message(line)?.subtype === "init");
}

function read_totals(message: ClaudeMessage): SessionTotals | undefined {
  const models = Object.entries(message.modelUsage ?? {});
  if (models.length === 0) {
    return undefined;
  }
  const sum = (read: (usage: (typeof models)[number][1]) => number | undefined): number =>
    models.reduce((total, [, usage]) => total + (read(usage) ?? 0), 0);
  const [main] = [...models].sort(([, a], [, b]) => (b.outputTokens ?? 0) - (a.outputTokens ?? 0));
  return {
    input_tokens: sum((usage) => (usage.inputTokens ?? 0) + (usage.cacheCreationInputTokens ?? 0)),
    output_tokens: sum((usage) => usage.outputTokens),
    cached_tokens: sum((usage) => usage.cacheReadInputTokens),
    api_price_usd: message.total_cost_usd ?? 0,
    model: main?.[0]
  };
}

/** What the plan was used for since `before`. It costs no money, so the price is only a note. */
export function usage_since(totals: SessionTotals | undefined, before?: SessionTotals): AdapterUsage | undefined {
  if (!totals) {
    return undefined;
  }
  // A total below the earlier one means that Claude Code started counting anew.
  const since = (read: (value: SessionTotals) => number): number => {
    const earlier = before ? read(before) : 0;
    return read(totals) >= earlier ? read(totals) - earlier : read(totals);
  };
  const input_tokens = since((value) => value.input_tokens);
  const output_tokens = since((value) => value.output_tokens);
  const cached_tokens = since((value) => value.cached_tokens);
  const price = since((value) => value.api_price_usd);
  return {
    input_tokens,
    output_tokens,
    cached_tokens,
    total_tokens: input_tokens + output_tokens + cached_tokens,
    cost_usd: 0,
    model: totals.model,
    notes: `Covered by the Claude plan. The API would have charged ${price < 0.01 ? "less than $0.01" : `about $${price.toFixed(2)}`}.`
  };
}

function stopped_outcome(stopped: StopReason, exit: ClaudeExit): Pick<ClaudeOutcome, "state" | "summary" | "until"> {
  switch (stopped.kind) {
    case "cancelled":
      return { state: "cancelled", summary: "Claude Code was stopped." };
    case "time_limit":
      return { state: "failed", summary: "Claude Code was stopped at its time limit." };
    case "api_key":
      return {
        state: "failed",
        summary: "Claude Code was stopped because it used an API key instead of the claude.ai plan. Sign in with `claude auth login`."
      };
    case "usage_credits":
      return {
        state: "limit",
        summary: "The Claude plan is used up or nearly so, and usage credits would be billed next. Turn them off on claude.ai to use the whole plan.",
        until: reset_time(stopped.resets_at, exit)
      };
  }
}

function reset_time(resets_at: number | undefined, exit: ClaudeExit): string {
  return new Date(resets_at && resets_at > exit.at ? resets_at : exit.at + UNKNOWN_RESET_WAIT_MS).toISOString();
}

export function read_outcome(output: string, exit: ClaudeExit): ClaudeOutcome {
  const messages = output.split("\n").flatMap((line) => parse_message(line) ?? []);
  const result = messages.filter(({ type }) => type === "result").at(-1);
  const details = {
    totals: result && read_totals(result),
    structured_output: result?.structured_output,
    denied_tools: (result?.permission_denials ?? []).flatMap(({ tool_name }) => tool_name ?? [])
  };
  if (exit.stopped) {
    return { ...details, ...stopped_outcome(exit.stopped, exit) };
  }
  if (!result) {
    const reason = exit.stderr.trim().split("\n").at(-1);
    return {
      ...details,
      state: "failed",
      summary: `Claude Code ended without a result (exit code ${exit.exit_code ?? "unknown"})${reason ? `: ${reason}` : "."}`
    };
  }

  const text = result.result || result.errors?.join("\n") || `Claude Code ended with "${result.subtype}".`;
  if (!result.is_error && result.subtype === "success") {
    return { ...details, state: "completed", summary: text };
  }
  const rejected = messages.filter(({ rate_limit_info }) => rate_limit_info?.status === "rejected").at(-1)?.rate_limit_info;
  if (rejected || /hit your .*limit/i.test(text)) {
    return {
      ...details,
      state: "limit",
      summary: `The Claude plan's limit is reached: ${text}`,
      until: reset_time(rejected?.resetsAt && rejected.resetsAt * 1000, exit)
    };
  }
  return { ...details, state: "failed", summary: text };
}
