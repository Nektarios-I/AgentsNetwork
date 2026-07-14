import type { AgentAdapter, AdapterHealthResult, AdapterStatusResult, AdapterSubmissionResult } from "@acp/adapter-sdk";
import type { ExecutionContext } from "@acp/contracts";
import { continueManifest } from "./manifest.ts";

export class ContinueAdapter implements AgentAdapter {
  manifest() {
    return continueManifest;
  }

  async healthCheck(): Promise<AdapterHealthResult> {
    return { healthy: true, message: "Continue adapter scaffold is available." };
  }

  async submitTask(_context: ExecutionContext): Promise<AdapterSubmissionResult> {
    return {
      adapterRunId: `continue-${Date.now()}`,
      state: "queued",
      isSynchronous: false
    };
  }

  async getStatus(adapterRunId: string): Promise<AdapterStatusResult> {
    return { state: "running", summary: `Running Continue task ${adapterRunId}` };
  }

  async collectReferences(adapterRunId: string): Promise<string[]> {
    return [`continue:${adapterRunId}`];
  }

  async sendFollowup(_adapterRunId: string, _instructions: string, _context?: unknown): Promise<void> {
    return;
  }

  async cancel(_adapterRunId: string): Promise<void> {
    return;
  }

  normalizeEvent(event: unknown): Record<string, unknown> {
    return { adapter: "continue", event };
  }
}
