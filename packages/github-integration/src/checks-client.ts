import { GitHubClient } from "./github-client.ts";

export class ChecksClient {
  private readonly client: GitHubClient;
  private readonly owner: string;
  private readonly repo: string;

  constructor(client: GitHubClient, owner: string, repo: string) {
    this.client = client;
    this.owner = owner;
    this.repo = repo;
  }

  async createCheckRun(name: string, headSha: string, status: string, summary?: string): Promise<unknown> {
    const response = await this.client.request(`/repos/${this.owner}/${this.repo}/check-runs`, {
      method: "POST",
      body: JSON.stringify({
        name,
        head_sha: headSha,
        status,
        output: summary
          ? {
              title: name,
              summary
            }
          : undefined
      })
    });

    return response.json();
  }
}
