import { GitHubClient } from "./github-client";

export class IssuesClient {
  constructor(private readonly client: GitHubClient, private readonly owner: string, private readonly repo: string) {}

  async getIssue(issueNumber: number): Promise<unknown> {
    const response = await this.client.request(`/repos/${this.owner}/${this.repo}/issues/${issueNumber}`);
    return response.json();
  }

  async createComment(issueNumber: number, body: string): Promise<unknown> {
    const response = await this.client.request(`/repos/${this.owner}/${this.repo}/issues/${issueNumber}/comments`, {
      method: "POST",
      body: JSON.stringify({ body })
    });

    return response.json();
  }
}
