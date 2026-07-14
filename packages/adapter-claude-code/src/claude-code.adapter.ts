import type { AgentAdapter, AdapterHealthResult, AdapterStatusResult, AdapterSubmissionResult } from "@acp/adapter-sdk";
import type { ExecutionContext } from "@acp/contracts";
import { claudeCodeManifest } from "./manifest.ts";

export class ClaudeCodeAdapter implements AgentAdapter {
  manifest() {
    return claudeCodeManifest;
  }

  async healthCheck(): Promise<AdapterHealthResult> {
    return { healthy: true, message: "Claude Code adapter scaffold is available." };
  }

  async submitTask(_context: ExecutionContext): Promise<AdapterSubmissionResult> {
    return {
      adapterRunId: `claude-${Date.now()}`,
      state: "queued",
      isSynchronous: false
    };
  }

  async getStatus(adapterRunId: string): Promise<AdapterStatusResult> {
    return { state: "running", summary: `Running Claude Code task ${adapterRunId}` };
  }

  async collectReferences(adapterRunId: string): Promise<string[]> {
    return [`claude-code:${adapterRunId}`];
  }

  async sendFollowup(_adapterRunId: string, _instructions: string, _context?: unknown): Promise<void> {
    return;
  }

  async cancel(_adapterRunId: string): Promise<void> {
    return;
  }

  normalizeEvent(event: unknown): Record<string, unknown> {
    return { adapter: "claude-code", event };
  }
}
