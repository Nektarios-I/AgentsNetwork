import { GitHubClient } from "./github-client";

export class ChecksClient {
  constructor(private readonly client: GitHubClient, private readonly owner: string, private readonly repo: string) {}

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
