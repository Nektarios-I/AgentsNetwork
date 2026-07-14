export type IntegrationMode = "live" | "stub";

export interface GitHubIntegrationConfig {
  mode: IntegrationMode;
  token?: string;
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

export function resolveIntegrationConfiguration(
  env: NodeJS.ProcessEnv = process.env
): ResolvedIntegrationConfiguration {
  const githubToken = env.ACP_GITHUB_TOKEN?.trim();
  const webhookSecret = env.ACP_GITHUB_WEBHOOK_SECRET?.trim();
  const perplexityApiKey = env.ACP_PERPLEXITY_API_KEY?.trim();

  const allowUnsignedWebhooks =
    isTruthy(webhookSecret) ? false : allowsUnsignedWebhooks(env);

  return {
    github: {
      mode: isTruthy(githubToken) ? "live" : "stub",
      token: githubToken,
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
