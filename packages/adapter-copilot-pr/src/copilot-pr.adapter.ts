import type { AgentAdapter, AdapterHealthResult, AdapterSubmissionResult, AdapterStatusResult } from "@acp/adapter-sdk";
import type { ExecutionContext } from "@acp/contracts";
import { copilotPrManifest } from "./manifest";

export class CopilotPrAdapter implements AgentAdapter {
  manifest() {
    return copilotPrManifest;
  }

  async healthCheck(): Promise<AdapterHealthResult> {
    return { healthy: true, message: "Copilot PR adapter is configured." };
  }

  async submitTask(_context: ExecutionContext): Promise<AdapterSubmissionResult> {
    return {
      adapterRunId: `copilot-${Date.now()}`,
      state: "submitted",
      isSynchronous: false
    };
  }

  async getStatus(adapterRunId: string): Promise<AdapterStatusResult> {
    return {
      state: "running",
      summary: `Tracking Copilot run ${adapterRunId}`
    };
  }

  async collectReferences(adapterRunId: string): Promise<string[]> {
    return [`copilot:${adapterRunId}`];
  }

  async sendFollowup(_adapterRunId: string, _instructions: string): Promise<void> {
    return;
  }

  async cancel(_adapterRunId: string): Promise<void> {
    return;
  }

  normalizeEvent(event: unknown): Record<string, unknown> {
    return { adapter: "copilot-pr", event };
  }
}
