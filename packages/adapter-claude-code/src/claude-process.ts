import { execFile, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { must_stop, parse_message, type ClaudeExit, type StopReason } from "./claude-output-parser.ts";

const SIGN_IN_TIMEOUT_MS = 30_000;
const CHECK_INTERVAL_MS = 500;

/**
 * --restricted takes away the shell and the web, keeps the file tools inside the working folder
 * and ignores the settings of the user and of the project. dontAsk refuses everything that is
 * not allowed by name, because nobody is there to answer.
 */
function common_args(tools: string[], model: string | undefined): string[] {
  return [
    "--print",
    "--output-format",
    "stream-json",
    "--verbose",
    "--restricted",
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--no-chrome",
    "--permission-mode",
    "dontAsk",
    "--permission-prompts",
    "none",
    "--tools",
    tools.join(","),
    ...(model ? ["--model", model] : [])
  ];
}

export function worker_args(input: { model?: string; session_id: string; resume: boolean }): string[] {
  return [
    ...common_args(["Read", "Glob", "Grep", "Edit", "Write"], input.model),
    "--allowedTools",
    "Edit,Write",
    input.resume ? "--resume" : "--session-id",
    input.session_id
  ];
}

export function reviewer_args(input: { model?: string; schema?: unknown }): string[] {
  return [
    ...common_args(["Read", "Glob", "Grep"], input.model),
    "--no-session-persistence",
    ...(input.schema ? ["--json-schema", JSON.stringify(input.schema)] : [])
  ];
}

/** Variables of Claude Code and Anthropic could bill an API key or change how the session works. */
export function claude_env(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const kept = Object.entries(env).filter(
    ([name]) =>
      name === "CLAUDE_CONFIG_DIR" ||
      !/^(ACP_|ANTHROPIC|CLAUDE)|PASSWORD|SECRET|TOKEN|API_?KEY|PRIVATE_KEY|CREDENTIAL/i.test(name)
  );
  return {
    ...Object.fromEntries(kept),
    // Both can be billed on top of a plan.
    CLAUDE_CODE_DISABLE_FAST_MODE: "1",
    CLAUDE_CODE_DISABLE_1M_CONTEXT: "1",
    // Notes of earlier sessions would make runs depend on each other.
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1"
  };
}

/** An npm installation has a script instead of a program. No shell is used, so nothing needs quoting. */
function to_program(command: string, args: string[]): [string, string[]] {
  return /\.[cm]?js$/i.test(command) ? [process.execPath, [command, ...args]] : [command, args];
}

/** Throws unless Claude Code is signed in with a claude.ai plan. Costs no usage. */
export async function check_sign_in(command: string): Promise<void> {
  const [program, args] = to_program(command, ["auth", "status", "--json"]);
  const { stdout, problem } = await new Promise<{ stdout: string; problem?: string }>((resolve) => {
    execFile(
      program,
      args,
      { env: claude_env(), timeout: SIGN_IN_TIMEOUT_MS, windowsHide: true },
      // Signed out, it exits with 1 but still prints the status.
      (error, out) => resolve({ stdout: out, problem: error?.message })
    );
  });

  let status: { loggedIn?: boolean; authMethod?: string };
  try {
    status = JSON.parse(stdout) as typeof status;
  } catch {
    throw new Error(
      `Claude Code could not be started with ACP_CLAUDE_CODE_CLI_COMMAND ("${command}"). ` +
        `Set it to the path of claude.exe or cli.js, not of a .cmd file.${problem ? ` ${problem}` : ""}`
    );
  }
  if (!status.loggedIn || status.authMethod !== "claude.ai") {
    throw new Error("Claude Code is not signed in with a claude.ai plan. Run `claude auth login` and choose the subscription.");
  }
}

function stop_tree(child: ChildProcess): void {
  if (process.platform === "win32" && child.pid) {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
    return;
  }
  child.kill("SIGTERM");
  setTimeout(() => child.kill("SIGKILL"), 5_000).unref();
}

/** Runs one session to its end, and ends it early when it must stop. */
export function run_claude(input: {
  command: string;
  args: string[];
  cwd: string;
  prompt: string;
  time_limit_ms: number;
  env?: NodeJS.ProcessEnv;
  /** Asked twice a second. */
  should_stop?: () => StopReason | undefined;
  on_output?: (text: string) => void;
}): Promise<ClaudeExit & { output: string }> {
  return new Promise((resolve) => {
    const [program, args] = to_program(input.command, input.args);
    const child = spawn(program, args, {
      cwd: input.cwd,
      env: input.env ?? claude_env(),
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"]
    });
    const started = Date.now();
    let output = "";
    let stderr = "";
    let line = "";
    let stopped: StopReason | undefined;

    const stop = (reason: StopReason | undefined): void => {
      if (reason && !stopped) {
        stopped = reason;
        stop_tree(child);
      }
    };
    const timer = setInterval(() => {
      stop(Date.now() - started >= input.time_limit_ms ? { kind: "time_limit" } : input.should_stop?.());
    }, CHECK_INTERVAL_MS);
    const finish = (exit_code?: number): void => {
      clearInterval(timer);
      resolve({ at: Date.now(), exit_code, stopped, stderr, output });
    };

    child.stdout.setEncoding("utf8").on("data", (text: string) => {
      output += text;
      input.on_output?.(text);
      const lines = (line + text).split("\n");
      line = lines.pop() ?? "";
      for (const complete of lines) {
        const message = parse_message(complete);
        stop(message && must_stop(message));
      }
    });
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      stderr = (stderr + text).slice(-4_000);
    });
    child.on("error", (error) => {
      stderr += error.message;
      finish();
    });
    child.on("close", (code) => finish(code ?? undefined));
    // The command may end before it has read everything; its exit then says why.
    child.stdin.on("error", () => undefined);
    child.stdin.end(input.prompt);
  });
}
