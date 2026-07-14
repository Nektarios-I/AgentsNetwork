import type { GitHubClient } from "@acp/github-integration";

export type CopilotPrAdapterMode = "live" | "stub";

export interface CopilotPrAdapterOptions {
  mode: CopilotPrAdapterMode;
  githubClient?: GitHubClient;
}

export interface CopilotRunRecord {
  adapterRunId: string;
  issueNumber?: number;
  issueUrl?: string;
  prNumber?: number;
  state: string;
}
