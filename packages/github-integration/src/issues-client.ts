import { GitHubClient } from "./github-client.ts";

export interface CreatedIssue {
  number: number;
  html_url: string;
  state: string;
}

export class IssuesClient {
  private readonly client: GitHubClient;
  private readonly owner: string;
  private readonly repo: string;

  constructor(client: GitHubClient, owner: string, repo: string) {
    this.client = client;
    this.owner = owner;
    this.repo = repo;
  }

  async createIssue(title: string, body: string): Promise<CreatedIssue> {
    const response = await this.client.request(`/repos/${this.owner}/${this.repo}/issues`, {
      method: "POST",
      body: JSON.stringify({ title, body })
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`GitHub issue creation failed (${response.status}): ${errorBody}`);
    }

    const payload = (await response.json()) as CreatedIssue;
    return payload;
  }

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
