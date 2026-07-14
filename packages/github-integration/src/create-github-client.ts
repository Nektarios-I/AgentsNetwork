import { GitHubClient } from "./github-client.ts";

export interface GitHubClientFactoryInput {
  mode: "live" | "stub";
  token?: string;
  baseUrl?: string;
}

export function createGitHubClientFromConfig(config: GitHubClientFactoryInput): GitHubClient | undefined {
  if (config.mode !== "live" || !config.token) {
    return undefined;
  }

  return new GitHubClient({
    token: config.token,
    baseUrl: config.baseUrl
  });
}
