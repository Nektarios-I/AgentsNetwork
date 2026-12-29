import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ScaffoldCliAdapter,
  type AdapterCancelResult,
  type AdapterHealthResult,
  type AdapterStatusResult,
  type AdapterSubmissionResult,
  type AgentAdapter
} from "@acp/adapter-sdk";
import type { ExecutionContext } from "@acp/contracts";
import { has_started, read_outcome, usage_since, type ClaudeExit, type SessionTotals } from "./claude-output-parser.ts";
import { check_sign_in, claude_env, worker_args } from "./claude-process.ts";
import { claudeCodeManifest } from "./manifest.ts";
import { build_claude_prompt, build_continue_prompt } from "./prompt-builder.ts";
import type { SupervisorJob } from "./supervisor.ts";

/** Everything ACP must know after a restart. */
export interface ClaudeRunRecord {
  adapterRunId: string;
  adapterId?: string;
  state?: string;
  session_id: string;
  workspace: string;
  /** Holds one numbered folder per start of the command. */
  folder: string;
  launches: number;
  launched_at: string;
  /** Starts after a lost process, since the last request. */
  recoveries: number;
  paused?: { until: string; reason: string };
  summary?: string;
  denied_tools?: string[];
  /** Totals of the session now, and before the current request. */
  totals?: SessionTotals;
  totals_before?: SessionTotals;
}

export interface ClaudeRunRecordStore {
  get(adapterRunId: string): Promise<unknown>;
  save(record: ClaudeRunRecord): Promise<void>;
}

export interface ClaudeCodeAdapterOptions {
  mode: "live" | "stub";
  command?: string;
  model?: string;
  workspaceRoot?: string;
  /** Of one start of the command. */
  timeLimitMs?: number;
  artifactRoot?: string;
  /** Without it, a restart of ACP loses the run. */
  recordStore?: ClaudeRunRecordStore;
}

const SUPERVISOR = fileURLToPath(new URL("./supervisor.ts", import.meta.url));
/** The supervisor reports twice a second. After this long it is gone. */
const LOST_AFTER_MS = 60_000;
const MAX_RECOVERIES = 2;
const CANCEL_WAIT_MS = 15_000;

const local_records = new Map<string, ClaudeRunRecord>();

export class ClaudeCodeAdapter implements AgentAdapter {
  private readonly options: ClaudeCodeAdapterOptions;
  private readonly stub: ScaffoldCliAdapter | undefined;

  constructor(options: ClaudeCodeAdapterOptions) {
    this.options = options;
    if (options.mode === "stub") {
      this.stub = new ScaffoldCliAdapter({
        adapterId: "claude-code",
        mode: "stub",
        manifest: claudeCodeManifest,
        buildArgs: () => []
      });
    }
  }

  manifest() {
    return claudeCodeManifest;
  }

  async healthCheck(): Promise<AdapterHealthResult> {
    return (
      this.stub?.healthCheck() ?? {
        healthy: true,
        message: `Claude Code is configured for live runs (${this.command()}). The sign-in is checked when a run starts.`
      }
    );
  }

  async submitTask(context: ExecutionContext): Promise<AdapterSubmissionResult> {
    if (this.stub) {
      return this.stub.submitTask(context);
    }
    const workspace = context.workspace_path ?? this.options.workspaceRoot;
    if (!workspace) {
      throw new Error("Claude Code needs a folder to work in. Set ACP_WORKSPACE_ROOT to the Git repository.");
    }

    await check_sign_in(this.command());
    const adapterRunId = `claude-code-${randomUUID()}`;
    const record: ClaudeRunRecord = {
      adapterRunId,
      adapterId: "claude-code",
      session_id: randomUUID(),
      workspace,
      folder: join(this.options.artifactRoot ?? join(process.cwd(), ".acp", "artifacts", "claude-code"), adapterRunId),
      launches: 0,
      launched_at: "",
      recoveries: 0
    };
    await this.launch(record, build_claude_prompt(context), false);
    return {
      adapterRunId,
      state: "running",
      isSynchronous: false,
      externalIds: { claude_session: record.session_id },
      metadata: { mode: "live", initiatedAt: record.launched_at }
    };
  }

  async getStatus(adapterRunId: string): Promise<AdapterStatusResult> {
    if (this.stub) {
      return this.stub.getStatus(adapterRunId);
    }
    const record = await this.load(adapterRunId);
    if (!record) {
      return { state: "failed", summary: `ACP has no record of Claude Code run ${adapterRunId}, so its result is unknown.` };
    }
    if (record.state === "running") {
      await this.refresh(record);
    }

    const folder = this.launch_folder(record);
    return {
      state: record.state as AdapterStatusResult["state"],
      summary: record.paused?.reason ?? record.summary ?? "Claude Code is working.",
      paused: record.paused,
      usage: record.state === "running" ? undefined : usage_since(record.totals, record.totals_before),
      metadata: {
        mode: "live",
        stdoutPath: join(folder, "output.jsonl"),
        ...(record.denied_tools?.length ? { deniedTools: record.denied_tools } : {})
      }
    };
  }

  async collectReferences(adapterRunId: string): Promise<string[]> {
    if (this.stub) {
      return this.stub.collectReferences(adapterRunId);
    }
    const record = await this.load(adapterRunId);
    return [`claude-code:${adapterRunId}`, ...(record ? [`claude-code:session:${record.session_id}`] : [])];
  }

  async sendFollowup(adapterRunId: string, instructions: string): Promise<void> {
    if (this.stub) {
      return this.stub.sendFollowup(adapterRunId, instructions);
    }
    const record = await this.load(adapterRunId);
    if (!record) {
      throw new Error(`ACP has no record of Claude Code run ${adapterRunId}, so it cannot continue it.`);
    }
    await check_sign_in(this.command());
    record.totals_before = record.totals;
    record.recoveries = 0;
    await this.launch(record, instructions.trim(), true);
  }

  async cancel(adapterRunId: string): Promise<AdapterCancelResult> {
    if (this.stub) {
      return { stopped: true, message: "Stub mode: nothing was running." };
    }
    const record = await this.load(adapterRunId);
    if (!record) {
      return { stopped: false, message: "ACP has no record of this Claude Code run; it may still be working." };
    }
    if (record.state !== "running") {
      return { stopped: true, message: "Claude Code had already ended." };
    }

    const folder = this.launch_folder(record);
    await writeFile(join(folder, "cancel"), "");
    const deadline = Date.now() + CANCEL_WAIT_MS;
    while (!existsSync(join(folder, "exit.json")) && !(await this.is_lost(record))) {
      if (Date.now() > deadline) {
        return { stopped: false, message: "Claude Code did not stop in time. It ends by itself at its time limit." };
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    record.state = "cancelled";
    record.paused = undefined;
    record.summary = "Claude Code was stopped.";
    await this.save(record);
    return { stopped: true, message: record.summary };
  }

  normalizeEvent(event: unknown): Record<string, unknown> {
    return { adapter: "claude-code", event };
  }

  private command(): string {
    if (!this.options.command) {
      throw new Error("Set ACP_CLAUDE_CODE_CLI_COMMAND to the claude command.");
    }
    return this.options.command;
  }

  private async load(id: string): Promise<ClaudeRunRecord | undefined> {
    const stored = this.options.recordStore ? await this.options.recordStore.get(id) : local_records.get(id);
    return stored as ClaudeRunRecord | undefined;
  }

  private async save(record: ClaudeRunRecord): Promise<void> {
    if (this.options.recordStore) {
      await this.options.recordStore.save(record);
    } else {
      local_records.set(record.adapterRunId, record);
    }
  }

  private launch_folder({ folder, launches }: ClaudeRunRecord): string {
    return join(folder, String(launches).padStart(3, "0"));
  }

  private async launch(record: ClaudeRunRecord, prompt: string, resume: boolean): Promise<void> {
    record.launches += 1;
    record.launched_at = new Date().toISOString();
    record.state = "running";
    record.paused = undefined;
    record.summary = undefined;
    const folder = this.launch_folder(record);
    const job: SupervisorJob = {
      command: this.command(),
      args: worker_args({ model: this.options.model, session_id: record.session_id, resume }),
      cwd: record.workspace,
      time_limit_ms: this.options.timeLimitMs ?? 3_600_000
    };
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "prompt.txt"), prompt);
    await writeFile(join(folder, "job.json"), JSON.stringify(job));
    // Saved first: a start that ACP does not know of could not be stopped.
    await this.save(record);

    const supervisor = spawn(process.execPath, [SUPERVISOR, folder], {
      env: claude_env(),
      detached: true,
      stdio: "ignore",
      windowsHide: true
    });
    await new Promise((resolve, reject) => supervisor.once("spawn", resolve).once("error", reject));
    supervisor.unref();
  }

  /** Continues the session with what it was asked last. */
  private async relaunch(record: ClaudeRunRecord): Promise<void> {
    const folder = this.launch_folder(record);
    const prompt = await readFile(join(folder, "prompt.txt"), "utf8");
    const started = has_started(await this.read_output(folder));
    if (started) {
      await this.launch(record, build_continue_prompt(prompt), true);
      return;
    }
    // Nothing reached this start. The session exists if an earlier start used it.
    const { args } = JSON.parse(await readFile(join(folder, "job.json"), "utf8")) as SupervisorJob;
    const resume = args.includes("--resume");
    record.session_id = resume ? record.session_id : randomUUID();
    await this.launch(record, prompt, resume);
  }

  private async read_output(folder: string): Promise<string> {
    return readFile(join(folder, "output.jsonl"), "utf8").catch(() => "");
  }

  private async is_lost(record: ClaudeRunRecord): Promise<boolean> {
    const reported = await stat(join(this.launch_folder(record), "alive")).then(
      ({ mtimeMs }) => mtimeMs,
      () => 0
    );
    return Date.now() - Math.max(reported, Date.parse(record.launched_at)) > LOST_AFTER_MS;
  }

  private async refresh(record: ClaudeRunRecord): Promise<void> {
    if (record.paused) {
      if (Date.parse(record.paused.until) <= Date.now()) {
        await this.relaunch(record);
      }
      return;
    }

    const folder = this.launch_folder(record);
    const lost = await this.is_lost(record);
    const raw = await readFile(join(folder, "exit.json"), "utf8").catch(() => undefined);
    if (!raw) {
      if (!lost) {
        return;
      }
      // After a long sleep of the computer it may still be there; two must not work at once.
      await writeFile(join(folder, "cancel"), "");
      if (record.recoveries >= MAX_RECOVERIES) {
        record.state = "failed";
        record.summary = `Claude Code was interrupted ${MAX_RECOVERIES + 1} times without finishing.`;
        await this.save(record);
        return;
      }
      record.recoveries += 1;
      await this.relaunch(record);
      return;
    }

    const outcome = read_outcome(await this.read_output(folder), JSON.parse(raw) as ClaudeExit);
    record.totals = outcome.totals ?? record.totals;
    if (outcome.state === "limit") {
      record.paused = { until: outcome.until!, reason: outcome.summary };
    } else {
      record.state = outcome.state;
      record.summary = outcome.summary;
      record.denied_tools = outcome.denied_tools;
    }
    await this.save(record);
  }
}
