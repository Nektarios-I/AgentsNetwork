#!/usr/bin/env node
/** node run-hidden.mjs <checkout> [task numbers]. Copies the hidden tests in, runs them, and removes them again. */
import { spawnSync } from "node:child_process";
import { cpSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const [folder, ...only] = process.argv.slice(2);
const checkout = resolve(folder);
const target = join(checkout, "tests", "hidden");
rmSync(target, { recursive: true, force: true });
cpSync(join(import.meta.dirname, "hidden"), target, { recursive: true });
const files = readdirSync(target).filter((file) => file.endsWith(".test.ts") && (only.length === 0 || only.some((id) => file.startsWith(id))));
let failed = false;
for (const [group, runner] of [
  [files.filter((file) => !file.includes(".redis.")), ["node_modules/vitest/vitest.mjs", "run"]],
  [files.filter((file) => file.includes(".redis.")), ["scripts/run-e2e.mjs"]]
]) {
  if (group.length > 0) {
    const { status } = spawnSync(process.execPath, [...runner, ...group.map((file) => `tests/hidden/${file}`), "--maxWorkers=3", "--testTimeout=60000", "--hookTimeout=60000"], { cwd: checkout, stdio: "inherit" });
    failed ||= status !== 0;
  }
}
rmSync(target, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
