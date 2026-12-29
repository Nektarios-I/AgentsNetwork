import type { ResolvedIntegrationConfiguration } from "@acp/config-loader";
import { resolveGitHubClientFromConfig } from "@acp/github-integration";
import type { AgentAdapter } from "@acp/adapter-sdk";
import type { AdapterRunRecordStore } from "@acp/persistence";

const ADAPTER_PACKAGES: Record<string, string> = {
  "copilot-pr": "@acp/adapter-copilot-pr",
  "cursor-agent": "@acp/adapter-cursor-agent",
  aider: "@acp/adapter-aider",
  "claude-code": "@acp/adapter-claude-code",
  "gemini-cli": "@acp/adapter-gemini-cli",
  continue: "@acp/adapter-continue"
};

const SCAFFOLD_ADAPTER_EXPORTS: Record<string, string> = {
  aider: "AiderAdapter",
  "gemini-cli": "GeminiCliAdapter",
  continue: "ContinueAdapter"
};

const SCAFFOLD_CONFIG_KEYS: Record<
  string,
  Exclude<keyof ResolvedIntegrationConfiguration["scaffold"], "asyncEnabled">
> = {
  aider: "aider",
  "gemini-cli": "geminiCli",
  continue: "continue"
};

export interface ResolveWorkerAdapterOptions {
  adapterRunRecordStore?: AdapterRunRecordStore;
}

export async function resolveWorkerAdapter(
  adapterId: string,
  integration: ResolvedIntegrationConfiguration,
  options: ResolveWorkerAdapterOptions = {}
): Promise<{ adapter: AgentAdapter; manifest: ReturnType<AgentAdapter["manifest"]> }> {
  const packageName = ADAPTER_PACKAGES[adapterId];

  if (!packageName) {
    throw new Error(
      `Unknown worker adapter "${adapterId}". Supported adapters: ${Object.keys(ADAPTER_PACKAGES).join(", ")}`
    );
  }

  const module = await import(packageName);

  if (adapterId === "copilot-pr") {
    const CopilotPrAdapter = module.CopilotPrAdapter as new (options?: {
      mode: "live" | "stub";
      githubClient?: Awaited<ReturnType<typeof resolveGitHubClientFromConfig>>;
      recordStore?: AdapterRunRecordStore;
    }) => AgentAdapter;

    const githubClient = await resolveGitHubClientFromConfig({
      mode: integration.github.mode,
      authMethod: integration.github.authMethod,
      token: integration.github.token,
      appId: integration.github.appId,
      privateKey: integration.github.privateKey,
      installationId: integration.github.installationId,
      baseUrl: integration.github.baseUrl
    });

    const adapter = new CopilotPrAdapter({
      mode: integration.github.mode,
      githubClient,
      recordStore: options.adapterRunRecordStore
    });

    return { adapter, manifest: adapter.manifest() };
  }

  if (adapterId === "cursor-agent") {
    const CursorAgentAdapter = module.CursorAgentAdapter as new (options: {
      mode: "live" | "stub";
      apiKey?: string;
      model?: string;
      runtime?: "local" | "cloud";
      workspaceRoot?: string;
      autoCreatePr?: boolean;
      recordStore?: AdapterRunRecordStore;
    }) => AgentAdapter;

    const adapter = new CursorAgentAdapter({
      mode: integration.cursor.mode,
      apiKey: integration.cursor.apiKey,
      model: integration.cursor.model,
      runtime: integration.cursor.runtime,
      workspaceRoot: integration.cursor.workspaceRoot,
      autoCreatePr: integration.cursor.autoCreatePr,
      recordStore: options.adapterRunRecordStore
    });

    return { adapter, manifest: adapter.manifest() };
  }

  if (adapterId === "claude-code") {
    const ClaudeCodeAdapter = module.ClaudeCodeAdapter as new (options: {
      mode: "live" | "stub";
      command?: string;
      model?: string;
      workspaceRoot?: string;
      timeLimitMs?: number;
      recordStore?: AdapterRunRecordStore;
    }) => AgentAdapter;

    const adapter = new ClaudeCodeAdapter({
      ...integration.scaffold.claudeCode,
      timeLimitMs: integration.limits.runTimeMs,
      recordStore: options.adapterRunRecordStore
    });

    return { adapter, manifest: adapter.manifest() };
  }

  const exportName = SCAFFOLD_ADAPTER_EXPORTS[adapterId];
  const configKey = SCAFFOLD_CONFIG_KEYS[adapterId];
  if (exportName && configKey && module[exportName]) {
    const scaffoldConfig = integration.scaffold[configKey];
    const AdapterClass = module[exportName] as new (options: {
      mode: "live" | "stub";
      command?: string;
      workspaceRoot?: string;
      asyncEnabled?: boolean;
    }) => AgentAdapter;

    const adapter = new AdapterClass({
      mode: scaffoldConfig.mode,
      command: scaffoldConfig.command,
      workspaceRoot: scaffoldConfig.workspaceRoot,
      asyncEnabled: integration.scaffold.asyncEnabled
    });

    return { adapter, manifest: adapter.manifest() };
  }

  throw new Error(`Adapter "${adapterId}" is registered but not yet wired in resolveWorkerAdapter.`);
}

export function listSupportedAdapters(): string[] {
  return Object.keys(ADAPTER_PACKAGES);
}
