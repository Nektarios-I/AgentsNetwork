import type {
  AgentAdapter,
  AdapterCancelResult,
  AdapterHealthResult,
  AdapterStatusResult,
  AdapterSubmissionResult
} from "@acp/adapter-sdk";
import type { AdapterManifest, ExecutionContext } from "@acp/contracts";

export const fakeAdapterManifest: AdapterManifest = {
  id: "fake-adapter",
  name: "Fake Adapter",
  version: "0.1.0",
  mode: "local_cli",
  maturity: "experimental",
  capabilities: ["can_edit_local_files", "can_run_tests", "can_cancel_run"],
  description: "Deterministic test adapter"
};

export class FakeAdapter implements AgentAdapter {
  manifest(): AdapterManifest {
    return fakeAdapterManifest;
  }

  async healthCheck(): Promise<AdapterHealthResult> {
    return { healthy: true, message: "fake adapter ready" };
  }

  async submitTask(context: ExecutionContext): Promise<AdapterSubmissionResult> {
    return {
      adapterRunId: `fake-${context.runId}`,
      state: "running",
      metadata: { taskId: context.taskId },
      isSynchronous: true
    };
  }

  async getStatus(adapterRunId: string): Promise<AdapterStatusResult> {
    return { state: "completed", summary: `completed ${adapterRunId}` };
  }

  async collectReferences(adapterRunId: string): Promise<string[]> {
    return [`fake:${adapterRunId}`];
  }

  async sendFollowup(_adapterRunId: string, _instructions: string, _context?: unknown): Promise<void> {
    return;
  }

  async cancel(_adapterRunId: string): Promise<AdapterCancelResult> {
    return { stopped: true, message: "The fake worker was stopped." };
  }

  normalizeEvent(event: unknown): Record<string, unknown> {
    return { event };
  }
}
