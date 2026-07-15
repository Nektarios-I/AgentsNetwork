import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

export function getRepoRoot(): string {
  const candidate = join(packageRoot, "..", "..");
  const marker = join(candidate, "scripts", "dev-cli.mjs");

  if (!existsSync(marker)) {
    throw new Error(`Could not resolve repo root from ${packageRoot} (missing ${marker})`);
  }

  return candidate;
}
