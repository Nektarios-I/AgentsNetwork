import { z } from "zod";
import { GitHubClient, read_response } from "./github-client.ts";

const PullRequestSchema = z.object({ number: z.number(), html_url: z.string().url() });

export type PullRequestReference = z.infer<typeof PullRequestSchema>;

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

  /** Open, closed or merged. */
  async findPullRequest(branch: string): Promise<PullRequestReference | undefined> {
    const head = encodeURIComponent(`${this.owner}:${branch}`);
    const response = await this.client.request(`/repos/${this.owner}/${this.repo}/pulls?state=all&head=${head}`);
    return z.array(PullRequestSchema).parse(await read_response(response, "Looking for the pull request"))[0];
  }

  async createPullRequest(input: { title: string; body: string; head: string; base: string }): Promise<PullRequestReference> {
    const response = await this.client.request(`/repos/${this.owner}/${this.repo}/pulls`, {
      method: "POST",
      body: JSON.stringify(input)
    });
    return PullRequestSchema.parse(await read_response(response, "Creating the pull request"));
  }

  async createReviewComment(pullNumber: number, body: string, commitId?: string): Promise<unknown> {
    const response = await this.client.request(`/repos/${this.owner}/${this.repo}/pulls/${pullNumber}/reviews`, {
      method: "POST",
      body: JSON.stringify({ body, commit_id: commitId, event: "COMMENT" })
    });

    return response.json();
  }
}
