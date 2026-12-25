export interface GitHubClientConfig {
  token: string;
  baseUrl?: string;
}

/** The parsed body, or an error that says what GitHub answered. */
export async function read_response(response: Response, action: string): Promise<unknown> {
  if (!response.ok) {
    throw new Error(`${action} failed: GitHub answered ${response.status}: ${(await response.text()).slice(0, 500)}`);
  }
  return response.json();
}

export class GitHubClient {
  private readonly config: GitHubClientConfig;

  constructor(config: GitHubClientConfig) {
    this.config = config;
  }

  async request(path: string, init: RequestInit = {}): Promise<Response> {
    const baseUrl = this.config.baseUrl ?? "https://api.github.com";
    const response = await fetch(`${baseUrl}${path}`, {
      signal: AbortSignal.timeout(30_000),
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
