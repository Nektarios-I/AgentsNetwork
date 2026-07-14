import { GitHubClient } from "./github-client.ts";

export class PullsClient {
  private readonly client: GitHubClient;
  private readonly owner: string;
  private readonly repo: string;

  constructor(client: GitHubClient, owner: string, repo: string) {
    this.client = client;
    this.owner = owner;
    this.repo = repo;
  }

  async getPullRequest(pullNumber: number): Promise<unknown> {
    const response = await this.client.request(`/repos/${this.owner}/${this.repo}/pulls/${pullNumber}`);
    return response.json();
  }

  async createReviewComment(pullNumber: number, body: string, commitId?: string): Promise<unknown> {
    const response = await this.client.request(`/repos/${this.owner}/${this.repo}/pulls/${pullNumber}/reviews`, {
      method: "POST",
      body: JSON.stringify({ body, commit_id: commitId, event: "COMMENT" })
    });

    return response.json();
  }
}
