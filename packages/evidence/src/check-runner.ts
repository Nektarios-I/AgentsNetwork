import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import type { CheckResult } from "@acp/contracts";
import { redactSecrets } from "./redact.ts";

export interface CheckCommandInput {
  /** Set by the user, in the environment or with the task. Never taken from a worker. */
  command: string;
  cwd: string;
  timeout_ms: number;
  name?: string;
  max_output_chars?: number;
  env?: NodeJS.ProcessEnv;
  /** Stops the command before its time limit. */
  signal?: AbortSignal;
}

/** The command runs code the worker wrote, so it must not see ACP's keys. */
function withoutSecrets(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(env).filter(
      ([name]) => !/^ACP_/i.test(name) && !/(PASSWORD|SECRET|TOKEN|API_?KEY|PRIVATE_KEY|CREDENTIAL)/i.test(name)
    )
  );
}

function stopProcessTree(child: ChildProcess): void {
  if (!child.pid) {
    return;
  }

  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
    return;
  }

  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

/** Runs the project's own check. Only the exit code decides whether it passed. */
export function runCheckCommand(input: CheckCommandInput): Promise<CheckResult> {
  const max_chars = input.max_output_chars ?? 20_000;
  const env = input.env ?? process.env;
  const started = Date.now();

  return new Promise((resolve) => {
    let output = "";
    let dropped = false;
    let timed_out = false;
    let settled = false;

    const child = spawn(input.command, {
      cwd: input.cwd,
      env: withoutSecrets(env),
      shell: true,
      detached: process.platform !== "win32",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    });

    // The end of the output holds the summary, so the start is what gets dropped.
    const append = (chunk: unknown): void => {
      output += String(chunk);
      if (output.length > max_chars * 4) {
        output = output.slice(-max_chars * 2);
        dropped = true;
      }
    };

    const finish = (exit_code: number | undefined, problem?: string): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      input.signal?.removeEventListener("abort", on_abort);
      const clean = redactSecrets([output.trim(), problem].filter(Boolean).join("\n"), env);
      const truncated = dropped || clean.length > max_chars;
      resolve({
        name: input.name ?? "tests",
        command: input.command,
        status: timed_out ? "timed_out" : exit_code === 0 ? "passed" : "failed",
        exit_code,
        duration_ms: Date.now() - started,
        output: truncated ? `[truncated: only the end is shown]\n${clean.slice(-max_chars)}` : clean,
        truncated
      });
    };

    const timer = setTimeout(() => {
      timed_out = true;
      stopProcessTree(child);
      finish(undefined, `Stopped after ${input.timeout_ms} ms.`);
    }, input.timeout_ms);

    const on_abort = (): void => {
      stopProcessTree(child);
      finish(undefined, "Stopped because the run ended.");
    };
    input.signal?.addEventListener("abort", on_abort, { once: true });
    if (input.signal?.aborted) {
      on_abort();
    }

    child.stdout.on("data", append);
    child.stderr.on("data", append);
    child.on("error", (error) => finish(undefined, error.message));
    child.on("close", (code) => finish(code ?? undefined));
  });
}
