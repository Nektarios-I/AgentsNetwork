import type { AgentAdapter, AdapterHealthResult, AdapterStatusResult, AdapterSubmissionResult } from "@acp/adapter-sdk";
import type { ExecutionContext } from "@acp/contracts";
import { buildAiderCommand } from "./aider-command-builder.ts";
import { aiderManifest } from "./manifest.ts";

export class AiderAdapter implements AgentAdapter {
  manifest() {
    return aiderManifest;
  }

  async healthCheck(): Promise<AdapterHealthResult> {
    return { healthy: true, message: "Aider adapter scaffold is available." };
  }

  async submitTask(context: ExecutionContext): Promise<AdapterSubmissionResult> {
    return {
      adapterRunId: `aider-${Date.now()}`,
      state: "queued",
      metadata: { command: buildAiderCommand({
        id: context.taskId,
        objective: "Execute task",
        targetRepository: context.repository,
        workerAdapterId: context.adapterId,
        policyProfile: "default-review-policy",
        evidenceRequirements: context.evidenceRequirements,
        constraints: [],
        metadata: {}
      }) },
      isSynchronous: false
    };
  }

  async getStatus(adapterRunId: string): Promise<AdapterStatusResult> {
    return { state: "running", summary: `Running Aider task ${adapterRunId}` };
  }

  async collectReferences(adapterRunId: string): Promise<string[]> {
    return [`aider:${adapterRunId}`];
  }

  async sendFollowup(_adapterRunId: string, _instructions: string, _context?: unknown): Promise<void> {
    return;
  }

  async cancel(_adapterRunId: string): Promise<void> {
    return;
  }

  normalizeEvent(event: unknown): Record<string, unknown> {
    return { adapter: "aider", event };
  }
}
