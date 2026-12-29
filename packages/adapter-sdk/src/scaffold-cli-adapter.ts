import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  AgentAdapter,
  AdapterCancelResult,
  AdapterFollowupContext,
  AdapterHealthResult,
  AdapterStatusResult,
  AdapterSubmissionResult
} from "./agent-adapter.ts";
import type { AdapterManifest, ExecutionContext } from "@acp/contracts";

export type ScaffoldCliMode = "live" | "stub";

export interface ScaffoldCliRunRecord {
  mode: ScaffoldCliMode;
  state: AdapterStatusResult["state"];
  summary: string;
  references: string[];
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  child?: ChildProcess;
  stdoutPath?: string;
  stderrPath?: string;
  logBytes?: { stdout: number; stderr: number };
}

export interface ScaffoldCliAdapterOptions {
  adapterId: string;
  mode: ScaffoldCliMode;
  command?: string;
  workspaceRoot?: string;
  manifest: AdapterManifest;
  buildArgs: (context: ExecutionContext) => string[];
  artifactRoot?: string;
  timeoutMs?: number;
  asyncEnabled?: boolean;
}

/** On Windows the command runs in a shell, and stopping only the shell would leave it running. */
function stopChild(child: ChildProcess): boolean {
  if (process.platform === "win32" && child.pid) {
    return spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }).status === 0;
  }
  return child.kill("SIGTERM");
}

async function ensureArtifactDir(root: string, adapterId: string): Promise<string> {
  const dir = join(root, adapterId);
  await mkdir(dir, { recursive: true });
  return dir;
}

async function readLogByteCounts(stdoutPath?: string, stderrPath?: string): Promise<{ stdout: number; stderr: number }> {
  const readSize = async (path?: string): Promise<number> => {
    if (!path) {
      return 0;
    }

    try {
      const fileStat = await stat(path);
      return fileStat.size;
    } catch {
      return 0;
    }
  };

  return {
    stdout: await readSize(stdoutPath),
    stderr: await readSize(stderrPath)
  };
}

export async function runScaffoldCliCommand(input: {
  command: string;
  args: string[];
  cwd: string;
  timeoutMs: number;
}): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn(input.command, input.args, {
      cwd: input.cwd,
      env: process.env,
      shell: process.platform === "win32"
    });

    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`CLI command timed out after ${input.timeoutMs}ms`));
    }, input.timeoutMs);

    child.stdout?.on("data", (chunk) => {
      stdout += String(chunk);
    });

    child.stderr?.on("data", (chunk) => {
      stderr += String(chunk);
    });

    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        stdout,
        stderr,
        exitCode: code ?? 1
      });
    });
  });
}

function spawnScaffoldCliCommandAsync(input: {
  command: string;
  args: string[];
  cwd: string;
  timeoutMs: number;
  stdoutPath: string;
  stderrPath: string;
  onComplete: (result: { exitCode: number }) => void;
}): ChildProcess {
  const stdoutStream = createWriteStream(input.stdoutPath, { flags: "w" });
  const stderrStream = createWriteStream(input.stderrPath, { flags: "w" });

  const child = spawn(input.command, input.args, {
    cwd: input.cwd,
    env: process.env,
    shell: process.platform === "win32"
  });

  const timer = setTimeout(() => {
    child.kill("SIGTERM");
  }, input.timeoutMs);

  child.stdout?.on("data", (chunk) => {
    stdoutStream.write(chunk);
  });

  child.stderr?.on("data", (chunk) => {
    stderrStream.write(chunk);
  });

  child.on("error", () => {
    clearTimeout(timer);
    stdoutStream.end();
    stderrStream.end();
    input.onComplete({ exitCode: 1 });
  });

  child.on("close", (code) => {
    clearTimeout(timer);
    stdoutStream.end();
    stderrStream.end();
    input.onComplete({ exitCode: code ?? 1 });
  });

  return child;
}

export class ScaffoldCliAdapter implements AgentAdapter {
  private readonly options: ScaffoldCliAdapterOptions;
  private readonly records = new Map<string, ScaffoldCliRunRecord>();

  constructor(options: ScaffoldCliAdapterOptions) {
    this.options = options;
  }

  manifest(): AdapterManifest {
    return this.options.manifest;
  }

  async healthCheck(): Promise<AdapterHealthResult> {
    if (this.options.mode === "stub") {
      return {
        healthy: true,
        message: `${this.options.adapterId} adapter is in stub mode — set ACP_${this.options.adapterId.toUpperCase().replace(/-/g, "_")}_CLI_COMMAND for live CLI execution.`
      };
    }

    if (!this.options.command) {
      return {
        healthy: false,
        message: `${this.options.adapterId} live mode requires a CLI command.`
      };
    }

    const executionMode = this.options.asyncEnabled === false ? "synchronous" : "async";
    return {
      healthy: true,
      message: `${this.options.adapterId} adapter is configured for live ${executionMode} CLI execution (${this.options.command}).`
    };
  }

  private objectiveFromContext(context: ExecutionContext): string {
    return context.environment.objective ?? "Execute task";
  }

  private shouldRunAsync(): boolean {
    return this.options.mode === "live" && this.options.asyncEnabled !== false;
  }

  private finalizeLiveRecord(adapterRunId: string, exitCode: number): void {
    const record = this.records.get(adapterRunId);
    if (!record || record.state === "cancelled") {
      return;
    }

    record.exitCode = exitCode;
    record.state = exitCode === 0 ? "completed" : "failed";
    record.summary =
      exitCode === 0
        ? `${this.options.adapterId} CLI completed successfully.`
        : `${this.options.adapterId} CLI failed with exit code ${exitCode}.`;
    record.child = undefined;
  }

  async submitTask(context: ExecutionContext): Promise<AdapterSubmissionResult> {
    const adapterRunId = `${this.options.adapterId}-${Date.now()}`;

    if (this.options.mode === "stub") {
      this.records.set(adapterRunId, {
        mode: "stub",
        state: "completed",
        summary: `Stub ${this.options.adapterId} run completed.`,
        references: [`${this.options.adapterId}:stub:${adapterRunId}`]
      });

      return {
        adapterRunId,
        state: "submitted",
        isSynchronous: true,
        metadata: { mode: "stub" }
      };
    }

    const command = this.options.command;
    if (!command) {
      throw new Error(`${this.options.adapterId} live mode requires a CLI command.`);
    }

    const cwd = context.workspace_path ?? this.options.workspaceRoot ?? process.cwd();
    const args = this.options.buildArgs(context);
    const artifactRoot = this.options.artifactRoot ?? join(process.cwd(), ".acp", "artifacts");
    const artifactDir = await ensureArtifactDir(artifactRoot, this.options.adapterId);
    const stdoutPath = join(artifactDir, `${adapterRunId}.stdout.txt`);
    const stderrPath = join(artifactDir, `${adapterRunId}.stderr.txt`);
    const references = [stdoutPath, stderrPath, `${this.options.adapterId}:live:${adapterRunId}`];
    const timeoutMs = this.options.timeoutMs ?? 300_000;

    if (this.shouldRunAsync()) {
      this.records.set(adapterRunId, {
        mode: "live",
        state: "running",
        summary: `${this.options.adapterId} CLI is running asynchronously.`,
        references,
        stdoutPath,
        stderrPath,
        logBytes: { stdout: 0, stderr: 0 }
      });

      const child = spawnScaffoldCliCommandAsync({
        command,
        args,
        cwd,
        timeoutMs,
        stdoutPath,
        stderrPath,
        onComplete: ({ exitCode }) => {
          this.finalizeLiveRecord(adapterRunId, exitCode);
        }
      });

      const record = this.records.get(adapterRunId);
      if (record) {
        record.child = child;
      }

      return {
        adapterRunId,
        state: "running",
        isSynchronous: false,
        metadata: {
          mode: "live",
          async: true,
          command,
          args,
          cwd,
          stdoutPath,
          stderrPath,
          objective: this.objectiveFromContext(context)
        }
      };
    }

    const result = await runScaffoldCliCommand({
      command,
      args,
      cwd,
      timeoutMs
    });

    await writeFile(stdoutPath, result.stdout, "utf8");
    await writeFile(stderrPath, result.stderr, "utf8");

    const state = result.exitCode === 0 ? "completed" : "failed";

    this.records.set(adapterRunId, {
      mode: "live",
      state,
      summary:
        result.exitCode === 0
          ? `${this.options.adapterId} CLI completed successfully.`
          : `${this.options.adapterId} CLI failed with exit code ${result.exitCode}.`,
      references,
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
      stdoutPath,
      stderrPath
    });

    return {
      adapterRunId,
      state: "submitted",
      isSynchronous: true,
      metadata: {
        mode: "live",
        async: false,
        command,
        args,
        cwd,
        exitCode: result.exitCode,
        objective: this.objectiveFromContext(context)
      }
    };
  }

  async getStatus(adapterRunId: string): Promise<AdapterStatusResult> {
    const record = this.records.get(adapterRunId);
    if (!record) {
      return { state: "failed", summary: `Unknown ${this.options.adapterId} run ${adapterRunId}` };
    }

    if (record.state === "running" && record.stdoutPath) {
      record.logBytes = await readLogByteCounts(record.stdoutPath, record.stderrPath);
    }

    return {
      state: record.state,
      summary: record.summary,
      metadata: {
        mode: record.mode,
        exitCode: record.exitCode,
        logBytes: record.logBytes,
        stdoutPath: record.stdoutPath,
        stderrPath: record.stderrPath
      }
    };
  }

  async collectReferences(adapterRunId: string): Promise<string[]> {
    return this.records.get(adapterRunId)?.references ?? [];
  }

  async sendFollowup(adapterRunId: string, instructions: string, _context?: AdapterFollowupContext): Promise<void> {
    const record = this.records.get(adapterRunId);
    if (!record || this.options.mode === "stub") {
      return;
    }

    record.summary = `Follow-up requested for ${adapterRunId}: ${instructions.slice(0, 120)}`;
  }

  async cancel(adapterRunId: string): Promise<AdapterCancelResult> {
    const record = this.records.get(adapterRunId);
    if (!record) {
      return { stopped: false, message: `ACP no longer knows this ${this.options.adapterId} run; it may still be running.` };
    }
    if (!record.child || record.state !== "running") {
      return { stopped: true, message: `The ${this.options.adapterId} command had already ended.` };
    }
    if (!stopChild(record.child)) {
      return { stopped: false, message: `The ${this.options.adapterId} command could not be stopped.` };
    }

    record.state = "cancelled";
    record.summary = `${this.options.adapterId} CLI run cancelled.`;
    record.child = undefined;
    return { stopped: true, message: `The ${this.options.adapterId} command was stopped.` };
  }

  normalizeEvent(event: unknown): Record<string, unknown> {
    return { adapter: this.options.adapterId, event };
  }
}
