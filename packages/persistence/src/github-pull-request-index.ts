type Redis = {
  set(key: string, value: string): Promise<unknown>;
  get(key: string): Promise<string | null | undefined>;
};

export interface PullRequestReference {
  owner: string;
  repo: string;
  number: number;
}

/**
 * Remembers which run a pull request belongs to. GitHub check events carry only
 * the pull request number, so without this index they cannot be matched to a run.
 */
export class GitHubPullRequestIndex {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async link(pullRequest: PullRequestReference, runId: string): Promise<void> {
    await this.redis.set(this.key(pullRequest), runId);
  }

  async findRunId(pullRequest: PullRequestReference): Promise<string | undefined> {
    return (await this.redis.get(this.key(pullRequest))) ?? undefined;
  }

  private key({ owner, repo, number }: PullRequestReference): string {
    return `github-pull-request:${owner}/${repo}#${number}`.toLowerCase();
  }
}
