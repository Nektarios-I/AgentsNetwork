import type { IntegrationMode } from "./integration-config.ts";

export type { IntegrationMode };

export interface ScaffoldAdapterIntegrationConfig {
  mode: IntegrationMode;
  command?: string;
  workspaceRoot: string;
}

export interface ScaffoldAdaptersConfiguration {
  /** `model`: the default of Claude Code when it is missing. */
  claudeCode: ScaffoldAdapterIntegrationConfig & { model?: string };
  geminiCli: ScaffoldAdapterIntegrationConfig;
  continue: ScaffoldAdapterIntegrationConfig;
  aider: ScaffoldAdapterIntegrationConfig;
  asyncEnabled: boolean;
}

export function isScaffoldCliAsyncEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env.ACP_SCAFFOLD_CLI_ASYNC ?? "true";
  return raw.trim().toLowerCase() !== "false";
}

function isTruthy(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function resolveScaffoldAdapter(
  env: NodeJS.ProcessEnv,
  commandEnvKey: string,
  workspaceRoot: string
): ScaffoldAdapterIntegrationConfig {
  const command = env[commandEnvKey]?.trim();
  return {
    mode: isTruthy(command) ? "live" : "stub",
    command,
    workspaceRoot
  };
}

export function resolveScaffoldAdaptersConfiguration(
  env: NodeJS.ProcessEnv = process.env,
  cwd = process.cwd()
): ScaffoldAdaptersConfiguration {
  const workspaceRoot =
    env.ACP_SCAFFOLD_WORKSPACE_ROOT?.trim() ||
    env.ACP_WORKSPACE_ROOT?.trim() ||
    env.ACP_CURSOR_WORKSPACE?.trim() ||
    cwd;

  return {
    claudeCode: {
      ...resolveScaffoldAdapter(env, "ACP_CLAUDE_CODE_CLI_COMMAND", workspaceRoot),
      model: env.ACP_CLAUDE_CODE_MODEL?.trim() || undefined
    },
    geminiCli: resolveScaffoldAdapter(env, "ACP_GEMINI_CLI_COMMAND", workspaceRoot),
    continue: resolveScaffoldAdapter(env, "ACP_CONTINUE_CLI_COMMAND", workspaceRoot),
    aider: resolveScaffoldAdapter(env, "ACP_AIDER_CLI_COMMAND", workspaceRoot),
    asyncEnabled: isScaffoldCliAsyncEnabled(env)
  };
}
