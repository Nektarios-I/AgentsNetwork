import type { GitHubClient } from "@acp/github-integration";

export type CopilotPrAdapterMode = "live" | "stub";

export interface CopilotPrAdapterOptions {
  mode: CopilotPrAdapterMode;
  githubClient?: GitHubClient;
}

export interface CopilotRunRecord {
  adapterRunId: string;
  owner?: string;
  repo?: string;
  issueNumber?: number;
  issueUrl?: string;
  prNumber?: number;
  state: string;
  lastFollowupAt?: string;
  lastFollowupMode?: "live" | "stub";
  lastFollowupPreview?: string;
}
