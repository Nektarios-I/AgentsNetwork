export interface CursorLaunchInput {
  apiKey: string;
  prompt: string;
  model?: string;
  runtime: "local" | "cloud";
  cwd?: string;
  repoSlug?: string;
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
}

export interface CursorFollowupInput {
  apiKey: string;
  agentId: string;
  prompt: string;
  model?: string;
  runtime: "local" | "cloud";
  cwd?: string;
  repoSlug?: string;
}

async function loadCursorSdk() {
  try {
    return await import("@cursor/sdk");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Failed to load @cursor/sdk (${message}). Install workspace dependencies and set ACP_CURSOR_API_KEY for live mode.`
    );
  }
}

function resolveModel(model?: string) {
  return { id: model ?? process.env.ACP_CURSOR_MODEL ?? "composer-2.5" };
}

function resolveRuntimeOptions(input: {
  runtime: "local" | "cloud";
  cwd?: string;
  repoSlug?: string;
}) {
  if (input.runtime === "cloud") {
    if (!input.repoSlug) {
      throw new Error("Cloud Cursor agent runtime requires a repository slug (owner/name).");
    }

    return { cloud: { repos: [input.repoSlug] } };
  }

  return {
    local: {
      cwd: input.cwd ?? process.cwd(),
      settingSources: [] as const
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
    const runId = run.id;
    const agentId = agent.agentId;

    return {
      agentId,
      runId,
      status: "running"
    };
  } finally {
    if (typeof agent[Symbol.asyncDispose] === "function") {
      await agent[Symbol.asyncDispose]();
    }
  }
}

export async function getCursorRunStatus(input: CursorRunStatusInput): Promise<string> {
  const { Agent } = await loadCursorSdk();

  try {
    const run = await Agent.getRun(input.runId, {
      apiKey: input.apiKey,
      runtime: input.runtime,
      agentId: input.agentId,
      ...(input.runtime === "local" && input.cwd ? { cwd: input.cwd } : {})
    });

    const status = (run as { status?: string }).status;
    if (status) {
      return status;
    }
  } catch {
    // Run may still be in flight; treat as running for evidence collection.
  }

  return "running";
}

export async function sendCursorAgentFollowup(input: CursorFollowupInput): Promise<{ runId: string; status: string }> {
  const { Agent } = await loadCursorSdk();
  const runtimeOptions = resolveRuntimeOptions({
    runtime: input.runtime,
    cwd: input.cwd,
    repoSlug: input.repoSlug
  });

  const agent = await Agent.resume(input.agentId, {
    apiKey: input.apiKey,
    model: resolveModel(input.model),
    ...runtimeOptions
  });

  try {
    const run = await agent.send(input.prompt);
    const result = await run.wait();
    return {
      runId: result.id ?? run.id,
      status: result.status
    };
  } finally {
    if (typeof agent[Symbol.asyncDispose] === "function") {
      await agent[Symbol.asyncDispose]();
    }
  }
}
