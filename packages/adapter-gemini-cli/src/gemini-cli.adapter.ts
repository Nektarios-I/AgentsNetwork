import type { AgentAdapter, AdapterHealthResult, AdapterStatusResult, AdapterSubmissionResult } from "@acp/adapter-sdk";
import type { ExecutionContext } from "@acp/contracts";
import { geminiCliManifest } from "./manifest.ts";

export class GeminiCliAdapter implements AgentAdapter {
  manifest() {
    return geminiCliManifest;
  }

  async healthCheck(): Promise<AdapterHealthResult> {
    return { healthy: true, message: "Gemini CLI adapter scaffold is available." };
  }

  async submitTask(_context: ExecutionContext): Promise<AdapterSubmissionResult> {
    return {
      adapterRunId: `gemini-${Date.now()}`,
      state: "queued",
      isSynchronous: false
    };
  }

  async getStatus(adapterRunId: string): Promise<AdapterStatusResult> {
    return { state: "running", summary: `Running Gemini task ${adapterRunId}` };
  }

  async collectReferences(adapterRunId: string): Promise<string[]> {
    return [`gemini-cli:${adapterRunId}`];
  }

  async sendFollowup(_adapterRunId: string, _instructions: string, _context?: unknown): Promise<void> {
    return;
  }

  async cancel(_adapterRunId: string): Promise<void> {
    return;
  }

  normalizeEvent(event: unknown): Record<string, unknown> {
    return { adapter: "gemini-cli", event };
  }
}
