import type { AdapterManifest, ExecutionContext } from "@acp/contracts";

export interface AdapterSubmissionResult {
  adapterRunId: string;
  state: "submitted" | "running" | "queued";
  externalIds?: Record<string, string>;
  metadata?: Record<string, unknown>;
  isSynchronous: boolean;
}

export interface AdapterStatusResult {
  state:
    | "created"
    | "queued"
    | "submitted"
    | "running"
    | "waiting_for_external_event"
    | "collecting_evidence"
    | "completed"
    | "failed"
    | "cancelled";
  summary?: string;
  metadata?: Record<string, unknown>;
}

export interface AdapterHealthResult {
  healthy: boolean;
  message?: string;
  metadata?: Record<string, unknown>;
}

export interface AdapterFollowupContext {
  runId?: string;
  github?: {
    owner?: string;
    repo?: string;
    issueNumber?: number;
    prNumber?: number;
  };
}

export interface AgentAdapter {
  manifest(): AdapterManifest;
  healthCheck(): Promise<AdapterHealthResult>;
  submitTask(context: ExecutionContext): Promise<AdapterSubmissionResult>;
  getStatus(adapterRunId: string): Promise<AdapterStatusResult>;
  collectReferences(adapterRunId: string): Promise<string[]>;
  sendFollowup(adapterRunId: string, instructions: string, context?: AdapterFollowupContext): Promise<void>;
  cancel(adapterRunId: string): Promise<void>;
  normalizeEvent(event: unknown): Record<string, unknown>;
}
