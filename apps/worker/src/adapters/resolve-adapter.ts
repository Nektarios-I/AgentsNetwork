import type { ResolvedIntegrationConfiguration } from "@acp/config-loader";
import { createGitHubClientFromConfig } from "@acp/github-integration";
import type { AgentAdapter } from "@acp/adapter-sdk";

const ADAPTER_PACKAGES: Record<string, string> = {
  "copilot-pr": "@acp/adapter-copilot-pr",
  aider: "@acp/adapter-aider",
  "claude-code": "@acp/adapter-claude-code",
  "gemini-cli": "@acp/adapter-gemini-cli",
  continue: "@acp/adapter-continue"
};

const SCAFFOLD_ADAPTER_EXPORTS: Record<string, string> = {
  aider: "AiderAdapter",
  "claude-code": "ClaudeCodeAdapter",
  "gemini-cli": "GeminiCliAdapter",
  continue: "ContinueAdapter"
};

export async function resolveWorkerAdapter(
  adapterId: string,
  integration: ResolvedIntegrationConfiguration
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
      githubClient?: ReturnType<typeof createGitHubClientFromConfig>;
    }) => AgentAdapter;

    const adapter = new CopilotPrAdapter({
      mode: integration.github.mode,
      githubClient: createGitHubClientFromConfig({
        mode: integration.github.mode,
        token: integration.github.token,
        baseUrl: integration.github.baseUrl
      })
    });

    return { adapter, manifest: adapter.manifest() };
  }

  const exportName = SCAFFOLD_ADAPTER_EXPORTS[adapterId];
  if (exportName && module[exportName]) {
    const AdapterClass = module[exportName] as new () => AgentAdapter;
    const adapter = new AdapterClass();
    return { adapter, manifest: adapter.manifest() };
  }

  throw new Error(`Adapter "${adapterId}" is registered but not yet wired in resolveWorkerAdapter.`);
}

export function listSupportedAdapters(): string[] {
  return Object.keys(ADAPTER_PACKAGES);
}
