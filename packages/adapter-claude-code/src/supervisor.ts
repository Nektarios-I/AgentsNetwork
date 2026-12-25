import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { run_claude } from "./claude-process.ts";

/**
 * Runs one Claude Code session outside ACP's worker, so that a restart of the worker does not
 * end it. The two talk through files in one folder; a process id could belong to another
 * program by the time it is used.
 */
export interface SupervisorJob {
  command: string;
  args: string[];
  cwd: string;
  time_limit_ms: number;
}

const folder = process.argv[2]!;
const file = (name: string): string => join(folder, name);
const job = JSON.parse(readFileSync(file("job.json"), "utf8")) as SupervisorJob;
const report_alive = (): void => writeFileSync(file("alive"), "");

report_alive();
const { output: _output, ...exit } = await run_claude({
  ...job,
  prompt: readFileSync(file("prompt.txt"), "utf8"),
  env: process.env,
  should_stop: () => {
    report_alive();
    return existsSync(file("cancel")) ? { kind: "cancelled" } : undefined;
  },
  on_output: (text) => appendFileSync(file("output.jsonl"), text)
});
// Renamed, so that nobody reads half of it.
writeFileSync(file("exit.tmp"), JSON.stringify(exit));
renameSync(file("exit.tmp"), file("exit.json"));
