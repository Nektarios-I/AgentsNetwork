#!/usr/bin/env node

/**
 * Loads the real app module graphs with the Node flags the apps are started
 * with. Vitest transpiles TypeScript itself, so it cannot catch syntax that
 * Node's type stripping rejects. Needs no Redis, network or keys.
 */

import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { getProjectRoot } from "./resolve-pnpm.mjs";

const ENTRY_POINTS = [
  "apps/control-plane/src/app.ts",
  "apps/worker/src/worker.ts",
  "apps/acp-ui/src/server.ts",
  // The worker imports adapters on demand, so its own module graph does not cover them.
  ...["copilot-pr", "cursor-agent", "aider", "claude-code", "gemini-cli", "continue"].map(
    (id) => `packages/adapter-${id}/src/index.ts`
  )
];

let failures = 0;

for (const entry of ENTRY_POINTS) {
  const url = pathToFileURL(join(getProjectRoot(), entry)).href;
  const result = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "--input-type=module", "-e", `await import(${JSON.stringify(url)}); process.exit(0);`],
    { cwd: getProjectRoot(), encoding: "utf8", timeout: 60_000 }
  );

  if (result.status === 0) {
    console.log(`[smoke] ok: ${entry}`);
  } else {
    failures += 1;
    console.error(`[smoke] FAILED: ${entry}\n${result.stderr}`);
  }
}

process.exit(failures === 0 ? 0 : 1);
