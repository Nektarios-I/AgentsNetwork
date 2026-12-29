import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

export function getProjectRoot() {
  return projectRoot;
}

export function resolvePnpmInvocation() {
  const localPnpmEntry = join(projectRoot, "node_modules", "pnpm", "bin", "pnpm.cjs");

  if (existsSync(localPnpmEntry)) {
    return {
      command: process.execPath,
      prefixArgs: [localPnpmEntry],
      source: "project-local"
    };
  }

  return {
    command: process.platform === "win32" ? "npx.cmd" : "npx",
    prefixArgs: ["--yes", "pnpm@10.12.4"],
    source: "npx-fallback",
    shell: process.platform === "win32"
  };
}

export function runPnpm(args, options = {}) {
  const { command, prefixArgs, shell = false } = resolvePnpmInvocation();

  return spawnSync(command, [...prefixArgs, ...args], {
    cwd: projectRoot,
    encoding: "utf8",
    stdio: options.inherit ? "inherit" : "pipe",
    shell,
    env: {
      ...process.env,
      CI: process.env.CI ?? "true"
    }
  });
}

// Called directly, as in CI: run pnpm with the given arguments.
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { status, error } = runPnpm(process.argv.slice(2), { inherit: true });
  if (error) {
    console.error(error.message);
  }
  process.exit(status ?? 1);
}
