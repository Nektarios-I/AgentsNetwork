import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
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
