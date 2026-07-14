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
}

export interface ResolvedIntegrationConfiguration {
  github: GitHubIntegrationConfig;
  perplexity: PerplexityIntegrationConfig;
}

function isTruthy(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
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

export function resolveIntegrationConfiguration(
  env: NodeJS.ProcessEnv = process.env
): ResolvedIntegrationConfiguration {
  const githubToken = env.ACP_GITHUB_TOKEN?.trim();
  const appId = env.ACP_GITHUB_APP_ID?.trim();
  const privateKey = normalizePrivateKey(env.ACP_GITHUB_APP_PRIVATE_KEY);
  const installationId = env.ACP_GITHUB_APP_INSTALLATION_ID?.trim();
  const webhookSecret = env.ACP_GITHUB_WEBHOOK_SECRET?.trim();
  const perplexityApiKey = env.ACP_PERPLEXITY_API_KEY?.trim();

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
      baseUrl: env.ACP_PERPLEXITY_API_BASE_URL ?? "https://api.perplexity.ai"
    }
  };
}
