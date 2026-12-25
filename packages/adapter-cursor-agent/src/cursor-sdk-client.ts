import type { AdapterUsage } from "@acp/adapter-sdk";

export interface CursorLaunchInput {
  apiKey: string;
  prompt: string;
  model?: string;
  runtime: "local" | "cloud";
  cwd?: string;
  repoSlug?: string;
  autoCreatePr?: boolean;
}

export interface CursorLaunchResult {
  agentId: string;
  runId: string;
  status: string;
}

export interface CursorRunStatusInput {
  apiKey: string;
  agentId: string;
  runId: string;
  runtime: "local" | "cloud";
  cwd?: string;
  probeTimeoutMs?: number;
}

export interface CursorRunStatusResult {
  status: string;
  pullRequestUrl?: string;
  usage?: AdapterUsage;
}

export interface CursorFollowupInput {
  apiKey: string;
  agentId: string;
  prompt: string;
  model?: string;
  runtime: "local" | "cloud";
  cwd?: string;
  repoSlug?: string;
  autoCreatePr?: boolean;
}

interface CursorRunHandle {
  id: string;
  status: string;
  wait(): Promise<unknown>;
  cancel(): Promise<void>;
}

/** Local runs live in this process: the agent must stay open until its run has finished. */
const active_runs = new Map<string, CursorRunHandle>();

function keep_until_finished(agent: { [Symbol.asyncDispose]?: () => Promise<void> }, run: CursorRunHandle): void {
  active_runs.set(run.id, run);
  void run
    .wait()
    .catch(() => undefined)
    .then(() => agent[Symbol.asyncDispose]?.())
    .catch(() => undefined)
    .finally(() => active_runs.delete(run.id));
}

export async function cancelCursorRun(input: Omit<CursorRunStatusInput, "probeTimeoutMs">): Promise<void> {
  const active = active_runs.get(input.runId);
  if (active) {
    await active.cancel();
    return;
  }

  const { Agent } = await loadCursorSdk();
  await Agent.cancelRun(input.runId, {
    apiKey: input.apiKey,
    runtime: input.runtime,
    agentId: input.agentId,
    ...(input.runtime === "local" && input.cwd ? { cwd: input.cwd } : {})
  });
}

export async function loadCursorSdk() {
  try {
    return await import("@cursor/sdk");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Failed to load @cursor/sdk (${message}). Install workspace dependencies and set ACP_CURSOR_API_KEY for live mode.`,
      { cause: error }
    );
  }
}

export function resolveModel(model?: string) {
  return { id: model ?? process.env.ACP_CURSOR_MODEL ?? "composer-2.5" };
}

function extractPullRequestUrl(value: unknown): string | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }

  const record = value as Record<string, unknown>;
  const candidates = [
    record.pullRequestUrl,
    record.pull_request_url,
    record.prUrl,
    (record.pullRequest as { url?: string } | undefined)?.url
  ];

  return candidates.find((candidate) => typeof candidate === "string" && candidate.length > 0) as string | undefined;
}

/** Cursor reports tokens but no cost. */
export function extractUsage(value: unknown): AdapterUsage | undefined {
  const usage = (value as { usage?: Record<string, number | undefined> } | undefined)?.usage;
  return usage
    ? {
        input_tokens: usage.inputTokens,
        output_tokens: usage.outputTokens,
        cached_tokens: usage.cacheReadTokens,
        total_tokens: usage.totalTokens
      }
    : undefined;
}

function resolveRuntimeOptions(input: {
  runtime: "local" | "cloud";
  cwd?: string;
  repoSlug?: string;
  autoCreatePr?: boolean;
}) {
  if (input.runtime === "cloud") {
    if (!input.repoSlug) {
      throw new Error("Cloud Cursor agent runtime requires a repository slug (owner/name).");
    }

    return {
      cloud: {
        repos: [
          {
            url: input.repoSlug.includes("://")
              ? input.repoSlug
              : `https://github.com/${input.repoSlug}`
          }
        ],
        autoCreatePR: input.autoCreatePr ?? false,
        skipReviewerRequest: true
      }
    };
  }

  return {
    local: {
      cwd: input.cwd ?? process.cwd(),
      settingSources: []
    }
  };
}

export async function launchCursorAgentRun(input: CursorLaunchInput): Promise<CursorLaunchResult> {
  const { Agent } = await loadCursorSdk();
  const runtimeOptions = resolveRuntimeOptions(input);

  const agent = await Agent.create({
    apiKey: input.apiKey,
    model: resolveModel(input.model),
    ...runtimeOptions
  });

  try {
    const run = await agent.send(input.prompt);
    keep_until_finished(agent, run);
    return { agentId: agent.agentId, runId: run.id, status: "running" };
  } catch (error) {
    await agent[Symbol.asyncDispose]?.();
    throw error;
  }
}

export async function getCursorRunStatus(input: CursorRunStatusInput): Promise<CursorRunStatusResult> {
  const { Agent } = await loadCursorSdk();
  const probeTimeoutMs = input.probeTimeoutMs ?? 300;

  try {
    const run = await Agent.getRun(input.runId, {
      apiKey: input.apiKey,
      runtime: input.runtime,
      agentId: input.agentId,
      ...(input.runtime === "local" && input.cwd ? { cwd: input.cwd } : {})
    });

    const directStatus = (run as { status?: string }).status;
    if (directStatus && directStatus !== "running") {
      return {
        status: directStatus,
        pullRequestUrl: extractPullRequestUrl(run),
        usage: extractUsage(run)
      };
    }

    if (run.supports("wait")) {
      const result = await Promise.race([
        run.wait(),
        new Promise<{ status: "running" }>((resolve) => setTimeout(() => resolve({ status: "running" }), probeTimeoutMs))
      ]);

      const status = (result as { status?: string }).status ?? "running";
      return {
        status,
        pullRequestUrl: extractPullRequestUrl(result),
        usage: extractUsage(result)
      };
    }
  } catch {
    // Run may still be in flight; treat as running for poll loop.
  }

  return { status: "running" };
}

/** Returns once the follow-up has started; its result is polled like that of the first run. */
export async function sendCursorAgentFollowup(input: CursorFollowupInput): Promise<{ runId: string; status: string }> {
  const { Agent } = await loadCursorSdk();
  const runtimeOptions = resolveRuntimeOptions({
    runtime: input.runtime,
    cwd: input.cwd,
    repoSlug: input.repoSlug,
    autoCreatePr: input.autoCreatePr
  });

  const agent = await Agent.resume(input.agentId, {
    apiKey: input.apiKey,
    model: resolveModel(input.model),
    ...runtimeOptions
  });

  try {
    const run = await agent.send(input.prompt);
    keep_until_finished(agent, run);
    return { runId: run.id, status: "running" };
  } catch (error) {
    await agent[Symbol.asyncDispose]?.();
    throw error;
  }
}
