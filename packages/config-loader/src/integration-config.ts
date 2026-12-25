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
  /** Where branches are pushed to. */
  gitBaseUrl: string;
}

export interface PerplexityIntegrationConfig {
  mode: IntegrationMode;
  apiKey?: string;
  model: string;
  baseUrl: string;
  timeoutMs: number;
}

export interface ReviewerConfig {
  provider: "perplexity" | "cursor" | "claude-code";
  mode: IntegrationMode;
  /** The provider's own default when it is missing. */
  model?: string;
  timeoutMs: number;
  /** What to set when no review is possible. */
  missing: string;
}

/** The command that tests the target project. Only the operator sets it. */
export interface LocalChecksConfig {
  command?: string;
  timeoutMs: number;
}

/** Money and time limits. Estimates count until a provider reports the real cost. */
export interface LimitsConfig {
  dailyUsd: number;
  workerCallUsd: number;
  reviewCallUsd: number;
  runTimeMs: number;
  /** Queued tasks that run at the same time. Parked ones do not count. */
  queueConcurrency: number;
}

export interface WorkspaceConfig {
  /** Default: `.acp-worktrees` next to the repository. */
  worktreeRoot?: string;
  /** Prepares a run's new folder, for example by installing dependencies. */
  setupCommand?: string;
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
  reviewer: ReviewerConfig;
  cursor: CursorIntegrationConfig;
  checks: LocalChecksConfig;
  limits: LimitsConfig;
  workspace: WorkspaceConfig;
  scaffold: ScaffoldAdaptersConfiguration;
}

function isTruthy(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function readPositiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return parsed > 0 ? parsed : fallback;
}

/** A limit that cannot be read must not become "no limit". */
function readAmount(name: string, value: string | undefined, fallback: number): number {
  if (!isTruthy(value)) {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${name} must be a number of US dollars, such as 5 or 0.5.`);
  }
  return parsed;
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

  const reviewer_model = env.ACP_REVIEWER_MODEL?.trim() || undefined;
  const provider = env.ACP_REVIEWER?.trim() || "perplexity";
  if (provider !== "perplexity" && provider !== "cursor" && provider !== "claude-code") {
    throw new Error(`ACP_REVIEWER is "${provider}", but it must be "perplexity", "cursor" or "claude-code".`);
  }
  const reviewer_setting = {
    perplexity: "ACP_PERPLEXITY_API_KEY",
    cursor: "ACP_CURSOR_API_KEY",
    "claude-code": "ACP_CLAUDE_CODE_CLI_COMMAND"
  }[provider];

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
      gitBaseUrl: (env.ACP_GITHUB_GIT_URL?.trim() || "https://github.com").replace(/\/$/, ""),
      webhookSecret,
      allowUnsignedWebhooks: isTruthy(webhookSecret) ? false : allowUnsignedWebhooks
    },
    perplexity: {
      mode: isTruthy(perplexityApiKey) ? "live" : "stub",
      apiKey: perplexityApiKey,
      model: (provider === "perplexity" && reviewer_model) || env.ACP_PERPLEXITY_MODEL || "sonar",
      baseUrl: env.ACP_PERPLEXITY_API_BASE_URL ?? "https://api.perplexity.ai",
      timeoutMs: readPositiveInteger(env.ACP_PERPLEXITY_TIMEOUT_MS, 120_000)
    },
    reviewer: {
      provider,
      mode: isTruthy(env[reviewer_setting]) ? "live" : "stub",
      model: reviewer_model,
      timeoutMs: readPositiveInteger(env.ACP_REVIEWER_TIMEOUT_MS, 600_000),
      missing: reviewer_setting
    },
    checks: {
      command: env.ACP_TEST_COMMAND?.trim() || undefined,
      timeoutMs: readPositiveInteger(env.ACP_TEST_TIMEOUT_MS, 600_000)
    },
    limits: {
      dailyUsd: readAmount("ACP_DAILY_LIMIT_USD", env.ACP_DAILY_LIMIT_USD, 5),
      workerCallUsd: readAmount("ACP_WORKER_CALL_ESTIMATE_USD", env.ACP_WORKER_CALL_ESTIMATE_USD, 0.5),
      reviewCallUsd: readAmount("ACP_REVIEW_CALL_ESTIMATE_USD", env.ACP_REVIEW_CALL_ESTIMATE_USD, 0.05),
      runTimeMs: readPositiveInteger(env.ACP_RUN_TIME_LIMIT_MS, 3_600_000),
      queueConcurrency: readPositiveInteger(env.ACP_QUEUE_CONCURRENCY, 1)
    },
    workspace: {
      worktreeRoot: env.ACP_WORKTREE_ROOT?.trim() || undefined,
      setupCommand: env.ACP_SETUP_COMMAND?.trim() || undefined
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
