import type { AdapterManifest, ExecutionContext, ProviderUsageSnippet } from "@acp/contracts";

export interface AdapterSubmissionResult {
  adapterRunId: string;
  state: "submitted" | "running" | "queued";
  externalIds?: Record<string, string>;
  metadata?: Record<string, unknown>;
  /** Optional provider usage; omit when unknown. Never invent token/cost numbers. */
  usage?: {
    source: "provider_reported" | "locally_estimated" | "unavailable";
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
    cost_usd?: number;
    model?: string;
    notes?: string;
  };
  isSynchronous: boolean;
}

/** What a worker call used, as reported by the provider. */
export type AdapterUsage = Pick<
  ProviderUsageSnippet,
  "input_tokens" | "output_tokens" | "cached_tokens" | "total_tokens" | "cost_usd" | "model" | "notes"
>;

export interface AdapterStatusResult {
  /** Only with a final state, and only what the provider really reported. */
  usage?: AdapterUsage;
  /** With "running": the provider's plan is used up. The adapter continues when asked after `until`. */
  paused?: { until: string; reason: string };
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

/** Whether the provider's work really ended. `message` is shown to the user. */
export interface AdapterCancelResult {
  stopped: boolean;
  message: string;
}

export interface AgentAdapter {
  manifest(): AdapterManifest;
  healthCheck(): Promise<AdapterHealthResult>;
  submitTask(context: ExecutionContext): Promise<AdapterSubmissionResult>;
  getStatus(adapterRunId: string): Promise<AdapterStatusResult>;
  collectReferences(adapterRunId: string): Promise<string[]>;
  sendFollowup(adapterRunId: string, instructions: string, context?: AdapterFollowupContext): Promise<void>;
  cancel(adapterRunId: string): Promise<AdapterCancelResult>;
  normalizeEvent(event: unknown): Record<string, unknown>;
}
