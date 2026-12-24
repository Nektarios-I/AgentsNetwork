import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Search from this file, not from the current folder: the apps start in
 * apps/worker and apps/control-plane, and containers start in /app.
 */
function findProjectRoot(): string | undefined {
  let current = dirname(fileURLToPath(import.meta.url));

  while (true) {
    if (existsSync(join(current, "config", "policies"))) {
      return current;
    }

    const parent = dirname(current);
    if (parent === current) {
      return undefined;
    }
    current = parent;
  }
}

const projectRoot = findProjectRoot();

/** Relative configuration paths are relative to the project root. */
export function resolveFromProjectRoot(path: string): string {
  return isAbsolute(path) ? path : resolve(projectRoot ?? process.cwd(), path);
}

/** ACP_CONFIG_DIR wins; otherwise the project's own config folder is used. */
export function resolveConfigDirectory(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.ACP_CONFIG_DIR?.trim();
  return resolveFromProjectRoot(configured || "config");
}
