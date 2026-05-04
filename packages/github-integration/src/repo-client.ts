import { GitHubClient } from "./github-client";

export class RepositoryClient {
  constructor(private readonly client: GitHubClient, private readonly owner: string, private readonly repo: string) {}

  async getRepository(): Promise<unknown> {
    const response = await this.client.request(`/repos/${this.owner}/${this.repo}`);
    return response.json();
  }
}
