import { spawn } from "node:child_process";
import { join } from "node:path";
import { getRepoRoot } from "./repo-root.ts";

export interface CliResult {
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
}

export interface RunRepoScriptOptions {
  timeoutMs?: number;
}

function formatCommand(scriptRelativePath: string, args: string[]): string {
  const quotedArgs = args.map((arg) => (/\s/.test(arg) ? JSON.stringify(arg) : arg));
  return `node ${scriptRelativePath}${quotedArgs.length > 0 ? ` ${quotedArgs.join(" ")}` : ""}`;
}

export function runRepoScript(
  scriptRelativePath: string,
  args: string[] = [],
  options: RunRepoScriptOptions = {}
): Promise<CliResult> {
  const repoRoot = getRepoRoot();
  const scriptPath = join(repoRoot, scriptRelativePath);
  const command = formatCommand(scriptRelativePath, args);
  const timeoutMs = options.timeoutMs ?? 120_000;

  return new Promise((resolve) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: repoRoot,
      env: process.env,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const finish = (exitCode: number | null) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timer);
      resolve({ command, stdout, stderr, exitCode });
    };

    child.stdout?.on("data", (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });

    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      stderr += error instanceof Error ? error.message : String(error);
      finish(1);
    });

    child.on("close", (code) => {
      finish(code);
    });

    const timer = setTimeout(() => {
      stderr += `\n[cli-runner] timed out after ${timeoutMs}ms`;
      child.kill();
      finish(null);
    }, timeoutMs);
  });
}

export function tryParseJson<T>(text: string): { ok: true; value: T } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "empty stdout" };
  }

  try {
    return { ok: true, value: JSON.parse(trimmed) as T };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}
