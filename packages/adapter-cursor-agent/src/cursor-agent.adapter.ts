import { randomUUID } from "node:crypto";
import type { AdapterCancelResult, AdapterFollowupContext, AgentAdapter, AdapterHealthResult, AdapterSubmissionResult, AdapterStatusResult } from "@acp/adapter-sdk";
import type { ExecutionContext } from "@acp/contracts";
import type { CursorAgentAdapterOptions, CursorRunRecord } from "./adapter-options.ts";
import { cancelCursorRun, getCursorRunStatus, launchCursorAgentRun, sendCursorAgentFollowup } from "./cursor-sdk-client.ts";
import { cursorAgentManifest } from "./manifest.ts";
import { buildCursorAgentPrompt } from "./prompt-builder.ts";

const runRecords = new Map<string, CursorRunRecord>();

function mapCursorStatusToAdapterState(status: string): AdapterStatusResult["state"] {
  switch (status) {
    case "finished":
      return "completed";
    case "error":
    case "expired":
      return "failed";
    case "cancelled":
      return "cancelled";
    case "running":
    default:
      return "running";
  }
}

export class CursorAgentAdapter implements AgentAdapter {
  private readonly options: CursorAgentAdapterOptions;

  constructor(options: CursorAgentAdapterOptions) {
    this.options = options;
  }

  manifest() {
    return cursorAgentManifest;
  }

  async healthCheck(): Promise<AdapterHealthResult> {
    if (this.options.mode === "live" && this.options.apiKey) {
      return {
        healthy: true,
        message: `Cursor agent adapter is configured for live ${this.options.runtime ?? "local"} runs.`
      };
    }

    return {
      healthy: true,
      message: "Cursor agent adapter is in stub mode — set ACP_CURSOR_API_KEY for live Cursor SDK runs."
    };
  }

  private async loadRecord(adapterRunId: string): Promise<CursorRunRecord | undefined> {
    if (this.options.recordStore) {
      const stored = await this.options.recordStore.get(adapterRunId);
      if (stored) {
        return stored as CursorRunRecord;
      }
    }

    return runRecords.get(adapterRunId);
  }

  private async persistRecord(record: CursorRunRecord): Promise<void> {
    runRecords.set(record.adapterRunId, record);

    if (this.options.recordStore) {
      await this.options.recordStore.save({
        ...record,
        adapterId: "cursor-agent"
      });
    }
  }

  async submitTask(context: ExecutionContext): Promise<AdapterSubmissionResult> {
    const adapterRunId = `cursor-run-${randomUUID()}`;
    const prompt = buildCursorAgentPrompt(context);
    const repoSlug = `${context.repository.owner}/${context.repository.name}`;
    const runtime = this.options.runtime ?? "local";
    const workspaceRoot = context.workspace_path ?? this.options.workspaceRoot ?? process.cwd();

    if (this.options.mode === "live" && this.options.apiKey) {
      const launched = await launchCursorAgentRun({
        apiKey: this.options.apiKey,
        prompt,
        model: this.options.model,
        runtime,
        cwd: workspaceRoot,
        repoSlug,
        autoCreatePr: this.options.autoCreatePr
      });

      const record: CursorRunRecord = {
        adapterRunId,
        cursorAgentId: launched.agentId,
        cursorRunId: launched.runId,
        runtime,
        workspaceRoot,
        repoSlug,
        state: launched.status
      };
      await this.persistRecord(record);

      return {
        adapterRunId,
        state: "submitted",
        externalIds: {
          cursor_agent: launched.agentId,
          cursor_run: launched.runId
        },
        metadata: {
          repository: context.repository,
          taskId: context.taskId,
          runId: context.runId,
          adapterId: context.adapterId,
          initiatedAt: new Date().toISOString(),
          mode: "live",
          runtime,
          promptPreview: prompt.slice(0, 200)
        },
        isSynchronous: false
      };
    }

    // Nothing runs in stub mode, so the simulated work is over at once.
    const state = context.environment.simulate_worker === "fail" ? "error" : "finished";
    await this.persistRecord({ adapterRunId, runtime, workspaceRoot, repoSlug, state });

    return {
      adapterRunId,
      state: "submitted",
      externalIds: {
        internal_run: adapterRunId
      },
      metadata: {
        repository: context.repository,
        taskId: context.taskId,
        runId: context.runId,
        adapterId: context.adapterId,
        initiatedAt: new Date().toISOString(),
        mode: "stub",
        promptPreview: prompt.slice(0, 200)
      },
      isSynchronous: false
    };
  }

  async getStatus(adapterRunId: string): Promise<AdapterStatusResult> {
    const record = await this.loadRecord(adapterRunId);

    if (
      this.options.mode === "live" &&
      this.options.apiKey &&
      record?.cursorAgentId &&
      record.cursorRunId &&
      record.runtime
    ) {
      const statusResult = await getCursorRunStatus({
        apiKey: this.options.apiKey,
        agentId: record.cursorAgentId,
        runId: record.cursorRunId,
        runtime: record.runtime,
        cwd: record.workspaceRoot
      });

      record.state = statusResult.status;
      if (statusResult.pullRequestUrl) {
        record.pullRequestUrl = statusResult.pullRequestUrl;
      }
      await this.persistRecord(record);

      return {
        state: mapCursorStatusToAdapterState(statusResult.status),
        summary: `Cursor run ${record.cursorRunId} (${statusResult.status})`,
        usage: statusResult.usage
      };
    }

    if (this.options.mode === "stub") {
      const state = mapCursorStatusToAdapterState(record?.state ?? "error");
      return { state, summary: `Simulated Cursor run ${adapterRunId} (stub mode): ${state}` };
    }

    return {
      state: "failed",
      summary: `Cursor run ${adapterRunId} has no saved record, so its result is unknown.`
    };
  }

  async collectReferences(adapterRunId: string): Promise<string[]> {
    const record = await this.loadRecord(adapterRunId);
    const references = [`cursor:${adapterRunId}`];

    if (record?.cursorAgentId) {
      references.push(`cursor:agent:${record.cursorAgentId}`);
    }

    if (record?.cursorRunId) {
      references.push(`cursor:run:${record.cursorRunId}`);
    }

    if (record?.pullRequestUrl) {
      references.push(record.pullRequestUrl);
    }

    return references;
  }

  async sendFollowup(adapterRunId: string, instructions: string, _context?: AdapterFollowupContext): Promise<void> {
    const record = (await this.loadRecord(adapterRunId)) ?? { adapterRunId, state: "submitted" };
    const body = instructions.trim();

    if (this.options.mode === "live" && this.options.apiKey && record.cursorAgentId && record.runtime) {
      const followup = await sendCursorAgentFollowup({
        apiKey: this.options.apiKey,
        agentId: record.cursorAgentId,
        prompt: body,
        model: this.options.model,
        runtime: record.runtime,
        cwd: record.workspaceRoot,
        repoSlug: record.repoSlug,
        autoCreatePr: this.options.autoCreatePr
      });

      record.cursorRunId = followup.runId;
      record.state = followup.status;
      record.lastFollowupAt = new Date().toISOString();
      record.lastFollowupMode = "live";
      record.lastFollowupPreview = body.slice(0, 200);
      await this.persistRecord(record);
      return;
    }

    record.lastFollowupAt = new Date().toISOString();
    record.lastFollowupMode = "stub";
    record.lastFollowupPreview = body.slice(0, 200);
    await this.persistRecord(record);
  }

  async cancel(adapterRunId: string): Promise<AdapterCancelResult> {
    if (this.options.mode === "stub") {
      return { stopped: true, message: "Stub mode: nothing was running." };
    }

    const record = await this.loadRecord(adapterRunId);
    if (!this.options.apiKey || !record?.cursorAgentId || !record.cursorRunId || !record.runtime) {
      return { stopped: false, message: "The Cursor run is not known to ACP, so it could not be stopped." };
    }

    try {
      await cancelCursorRun({
        apiKey: this.options.apiKey,
        agentId: record.cursorAgentId,
        runId: record.cursorRunId,
        runtime: record.runtime,
        cwd: record.workspaceRoot
      });
      return { stopped: true, message: `Cursor run ${record.cursorRunId} was stopped.` };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return { stopped: false, message: `Cursor could not stop run ${record.cursorRunId}: ${reason}` };
    }
  }

  normalizeEvent(event: unknown): Record<string, unknown> {
    return { adapter: "cursor-agent", event };
  }
}
