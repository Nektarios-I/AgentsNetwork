import type { AdapterRunRecordStore } from "@acp/persistence";

export type CursorAgentAdapterMode = "live" | "stub";
export type CursorAgentRuntime = "local" | "cloud";

export interface CursorAgentAdapterOptions {
  mode: CursorAgentAdapterMode;
  apiKey?: string;
  model?: string;
  runtime?: CursorAgentRuntime;
  workspaceRoot?: string;
  autoCreatePr?: boolean;
  recordStore?: AdapterRunRecordStore;
}

export interface CursorRunRecord {
  adapterRunId: string;
  cursorAgentId?: string;
  cursorRunId?: string;
  runtime?: CursorAgentRuntime;
  workspaceRoot?: string;
  repoSlug?: string;
  pullRequestUrl?: string;
  state?: string;
  lastFollowupAt?: string;
  lastFollowupMode?: "live" | "stub";
  lastFollowupPreview?: string;
}
