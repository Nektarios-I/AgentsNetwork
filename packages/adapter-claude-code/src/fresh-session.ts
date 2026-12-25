import type { AdapterUsage } from "@acp/adapter-sdk";
import { read_outcome, usage_since } from "./claude-output-parser.ts";
import { check_sign_in, claude_env, reviewer_args, run_claude } from "./claude-process.ts";

/** The plan cannot be used before `until`. */
export class ClaudeLimitError extends Error {
  readonly until: string;

  constructor(message: string, until: string) {
    super(message);
    this.name = "ClaudeLimitError";
    this.until = until;
  }
}

/** Asks a new session that can only read files in `cwd` and knows nothing of earlier ones. */
export async function ask_fresh_session(input: {
  command: string;
  model?: string;
  cwd: string;
  prompt: string;
  /** JSON Schema of the answer. */
  schema?: unknown;
  timeout_ms: number;
}): Promise<{ text: string; usage?: AdapterUsage }> {
  await check_sign_in(input.command);
  const { output, ...exit } = await run_claude({
    command: input.command,
    args: reviewer_args(input),
    cwd: input.cwd,
    prompt: input.prompt,
    time_limit_ms: input.timeout_ms,
    // The author of the change could have put instructions for the reviewer there.
    env: { ...claude_env(), CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1" }
  });
  const outcome = read_outcome(output, exit);
  if (outcome.state === "limit") {
    throw new ClaudeLimitError(outcome.summary, outcome.until!);
  }
  if (outcome.state !== "completed") {
    throw new Error(outcome.summary);
  }
  return {
    text: outcome.structured_output === undefined ? outcome.summary : JSON.stringify(outcome.structured_output),
    usage: usage_since(outcome.totals)
  };
}
