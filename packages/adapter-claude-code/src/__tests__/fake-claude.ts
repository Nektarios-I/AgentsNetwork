import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export interface FakeStep {
  edits?: Record<string, string>;
  /** Written before the result, such as a rate_limit_event. */
  messages?: unknown[];
  delay_ms?: number;
  /** The plan is used up, and resets this long after the call. */
  limit_ms?: number;
  /** Merged into the result message. Null: the command ends without one. */
  result?: Record<string, unknown> | null;
  api_key_source?: string;
  exit_code?: number;
}

export interface FakeCall {
  args: string[];
  prompt: string;
  cwd: string;
  env: Record<string, string>;
}

export const limit_reached = (limit_ms: number): FakeStep => ({
  limit_ms,
  result: { is_error: true, api_error_status: 429, result: "You've hit your session limit · resets 3:45pm" }
});

/** A scripted `claude`. Set FAKE_CLAUDE_DIR to `folder` before it is used. */
export function create_fake_claude() {
  const folder = mkdtempSync(join(tmpdir(), "fake-claude-"));
  const read = (name: string): string => (existsSync(join(folder, name)) ? readFileSync(join(folder, name), "utf8") : "");
  let count = 0;
  return {
    folder,
    command: fileURLToPath(new URL("./fake-claude.mjs", import.meta.url)),
    next(...steps: FakeStep[]): void {
      for (const step of steps) {
        writeFileSync(join(folder, `step-${String((count += 1)).padStart(3, "0")}.json`), JSON.stringify(step));
      }
    },
    sign_in(status: Record<string, unknown>): void {
      writeFileSync(join(folder, "auth.json"), JSON.stringify(status));
    },
    calls: (): FakeCall[] => read("calls.jsonl").split("\n").filter(Boolean).map((line) => JSON.parse(line) as FakeCall),
    /** How many calls came to their own end. */
    finished: (): number => read("finished").length,
    waiting: (): number => readdirSync(folder).filter((name) => name.startsWith("step-")).length
  };
}

export const flag = (call: FakeCall | undefined, name: string): string | undefined =>
  call?.args.includes(name) ? call.args[call.args.indexOf(name) + 1] : undefined;
