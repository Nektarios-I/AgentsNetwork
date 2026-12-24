export type IntegrationMode = "live" | "stub";

export type GitHubAuthMethod = "pat" | "app";

export interface GitHubIntegrationConfig {
  mode: IntegrationMode;
  authMethod?: GitHubAuthMethod;
  token?: string;
  appId?: string;
  privateKey?: string;
  installationId?: string;
  baseUrl: string;
  webhookSecret?: string;
  allowUnsignedWebhooks: boolean;
}

export interface PerplexityIntegrationConfig {
  mode: IntegrationMode;
  apiKey?: string;
  model: string;
  baseUrl: string;
  timeoutMs: number;
}

/** The command that tests the target project. Only the operator sets it. */
export interface LocalChecksConfig {
  command?: string;
  timeoutMs: number;
}

export interface CursorIntegrationConfig {
  mode: IntegrationMode;
  apiKey?: string;
  model: string;
  runtime: "local" | "cloud";
  workspaceRoot?: string;
  autoCreatePr: boolean;
  webhookSecret?: string;
  allowUnsignedWebhooks: boolean;
  pollIntervalMs: number;
  pollMaxAttempts: number;
}

export interface ResolvedIntegrationConfiguration {
  github: GitHubIntegrationConfig;
  perplexity: PerplexityIntegrationConfig;
  cursor: CursorIntegrationConfig;
  checks: LocalChecksConfig;
  scaffold: ScaffoldAdaptersConfiguration;
}

function isTruthy(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function readPositiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return parsed > 0 ? parsed : fallback;
}

function allowsUnsignedWebhooks(env: NodeJS.ProcessEnv): boolean {
  const nodeEnv = env.NODE_ENV ?? env.ACP_NODE_ENV ?? "development";
  const isLocalEnv = nodeEnv === "development" || nodeEnv === "test";
  return isLocalEnv && (env.ACP_GITHUB_WEBHOOK_ALLOW_UNSIGNED ?? "true").toLowerCase() !== "false";
}

function normalizePrivateKey(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  return value.replace(/\\n/g, "\n").trim();
}

import { resolveScaffoldAdaptersConfiguration, type ScaffoldAdaptersConfiguration } from "./scaffold-adapter-config.ts";

export function resolveIntegrationConfiguration(
  env: NodeJS.ProcessEnv = process.env
): ResolvedIntegrationConfiguration {
  const githubToken = env.ACP_GITHUB_TOKEN?.trim();
  const appId = env.ACP_GITHUB_APP_ID?.trim();
  const privateKey = normalizePrivateKey(env.ACP_GITHUB_APP_PRIVATE_KEY);
  const installationId = env.ACP_GITHUB_APP_INSTALLATION_ID?.trim();
  const webhookSecret = env.ACP_GITHUB_WEBHOOK_SECRET?.trim();
  const perplexityApiKey = env.ACP_PERPLEXITY_API_KEY?.trim();
  const cursorApiKey = env.ACP_CURSOR_API_KEY?.trim();
  const cursorWebhookSecret = env.ACP_CURSOR_WEBHOOK_SECRET?.trim();

  const hasPatAuth = isTruthy(githubToken);
  const hasAppAuth = isTruthy(appId) && isTruthy(privateKey) && isTruthy(installationId);
  const githubLive = hasPatAuth || hasAppAuth;

  const allowUnsignedWebhooks =
    isTruthy(webhookSecret) ? false : allowsUnsignedWebhooks(env);

  return {
    github: {
      mode: githubLive ? "live" : "stub",
      authMethod: hasAppAuth ? "app" : hasPatAuth ? "pat" : undefined,
      token: githubToken,
      appId,
      privateKey,
      installationId,
      baseUrl: env.ACP_GITHUB_API_BASE_URL ?? "https://api.github.com",
      webhookSecret,
      allowUnsignedWebhooks: isTruthy(webhookSecret) ? false : allowUnsignedWebhooks
    },
    perplexity: {
      mode: isTruthy(perplexityApiKey) ? "live" : "stub",
      apiKey: perplexityApiKey,
      model: env.ACP_PERPLEXITY_MODEL ?? "sonar",
      baseUrl: env.ACP_PERPLEXITY_API_BASE_URL ?? "https://api.perplexity.ai",
      timeoutMs: readPositiveInteger(env.ACP_PERPLEXITY_TIMEOUT_MS, 120_000)
    },
    checks: {
      command: env.ACP_TEST_COMMAND?.trim() || undefined,
      timeoutMs: readPositiveInteger(env.ACP_TEST_TIMEOUT_MS, 600_000)
    },
    cursor: {
      mode: isTruthy(cursorApiKey) ? "live" : "stub",
      apiKey: cursorApiKey,
      model: env.ACP_CURSOR_MODEL ?? "composer-2.5",
      runtime: env.ACP_CURSOR_RUNTIME === "cloud" ? "cloud" : "local",
      workspaceRoot: env.ACP_CURSOR_WORKSPACE?.trim() || env.ACP_WORKSPACE_ROOT?.trim(),
      autoCreatePr: (env.ACP_CURSOR_AUTO_CREATE_PR ?? "false").toLowerCase() === "true",
      webhookSecret: cursorWebhookSecret,
      allowUnsignedWebhooks: isTruthy(cursorWebhookSecret)
        ? false
        : allowsUnsignedWebhooks(env),
      pollIntervalMs: Number.parseInt(env.ACP_ADAPTER_POLL_INTERVAL_MS ?? "5000", 10),
      pollMaxAttempts: Number.parseInt(env.ACP_ADAPTER_POLL_MAX_ATTEMPTS ?? "120", 10)
    },
    scaffold: resolveScaffoldAdaptersConfiguration(env)
  };
}
