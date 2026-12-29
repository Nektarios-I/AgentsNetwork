import { z } from "zod";
import { GitHubClient, read_response } from "./github-client.ts";

export class RepositoryClient {
  private readonly client: GitHubClient;
  private readonly owner: string;
  private readonly repo: string;

  constructor(client: GitHubClient, owner: string, repo: string) {
    this.client = client;
    this.owner = owner;
    this.repo = repo;
  }

  async getRepository(): Promise<unknown> {
    const response = await this.client.request(`/repos/${this.owner}/${this.repo}`);
    return response.json();
  }

  async getDefaultBranch(): Promise<string> {
    const response = await this.client.request(`/repos/${this.owner}/${this.repo}`);
    return z.object({ default_branch: z.string().min(1) }).parse(await read_response(response, "Reading the repository"))
      .default_branch;
  }
}
