export interface GitHubClientConfig {
  token: string;
  baseUrl?: string;
}

export class GitHubClient {
  private readonly config: GitHubClientConfig;

  constructor(config: GitHubClientConfig) {
    this.config = config;
  }

  async request(path: string, init: RequestInit = {}): Promise<Response> {
    const baseUrl = this.config.baseUrl ?? "https://api.github.com";
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${this.config.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init.headers ?? {})
      }
    });

    return response;
  }
}
