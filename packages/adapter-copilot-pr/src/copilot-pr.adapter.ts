import { randomUUID } from "node:crypto";
import type { AgentAdapter, AdapterHealthResult, AdapterSubmissionResult, AdapterStatusResult } from "@acp/adapter-sdk";
import type { ExecutionContext } from "@acp/contracts";
import { copilotPrManifest } from "./manifest";

/**
 * A1.3: Real internal adapter execution for copilot-pr.
 * Does not integrate with GitHub yet, but produces realistic structured results.
 */
export class CopilotPrAdapter implements AgentAdapter {
  manifest() {
    return copilotPrManifest;
  }

  async healthCheck(): Promise<AdapterHealthResult> {
    return { healthy: true, message: "Copilot PR adapter is configured." };
  }

  /**
   * A1.3: Real adapter execution step.
   * Generates a realistic execution result without GitHub API integration.
   * Returns a normalized internal result that downstream components can consume.
   */
  async submitTask(context: ExecutionContext): Promise<AdapterSubmissionResult> {
    const adapterRunId = `copilot-run-${randomUUID()}`;

    // A1.3: Structured execution result reflecting real adapter work
    // (No GitHub API yet; this is internal structured result)
    return {
      adapterRunId,
      state: "submitted",
      externalIds: {
        internal_run: adapterRunId,
        // In A1.x+: would include github_pr, github_run, etc.
        // For A1.3: kept internal-only to avoid GitHub leakage
      },
      metadata: {
        repository: {
          owner: context.repository.owner,
          name: context.repository.name,
          ref: context.repository.ref || "HEAD"
        },
        taskId: context.taskId,
        runId: context.runId,
        adapterId: context.adapterId,
        initiatedAt: new Date().toISOString(),
        workingDirectory: context.workingDirectory,
        evidenceRequirements: context.evidenceRequirements
      },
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
