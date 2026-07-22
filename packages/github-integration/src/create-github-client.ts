import { GitHubClient } from "./github-client.ts";
import { fetchInstallationAccessToken } from "./github-app-auth.ts";

export interface GitHubClientFactoryInput {
  mode: "live" | "stub";
  authMethod?: "pat" | "app";
  token?: string;
  appId?: string;
  privateKey?: string;
  installationId?: string;
  baseUrl?: string;
}

export function createGitHubClientFromConfig(config: GitHubClientFactoryInput): GitHubClient | undefined {
  if (config.mode !== "live" || config.authMethod === "app") {
    return undefined;
  }

  if (!config.token) {
    return undefined;
  }

  return new GitHubClient({
    token: config.token,
    baseUrl: config.baseUrl
  });
}

export async function resolveGitHubClientFromConfig(config: GitHubClientFactoryInput): Promise<GitHubClient | undefined> {
  if (config.mode !== "live") {
    return undefined;
  }

  if (config.authMethod === "app") {
    if (!config.appId || !config.privateKey || !config.installationId) {
      return undefined;
    }

    const token = await fetchInstallationAccessToken({
      appId: config.appId,
      privateKeyPem: config.privateKey,
      installationId: config.installationId,
      baseUrl: config.baseUrl
    });

    return new GitHubClient({ token, baseUrl: config.baseUrl });
  }

  return createGitHubClientFromConfig(config);
}
