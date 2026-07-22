#!/usr/bin/env node

/**
 * Run project-local pnpm with captured stdout/stderr for acp-ui Tools screen.
 * Usage: node scripts/ui-pnpm-run.mjs test
 *        node scripts/ui-pnpm-run.mjs run test:e2e
 */

import { runPnpm } from "./resolve-pnpm.mjs";

const args = process.argv.slice(2);

if (args.length === 0) {
  console.error("Usage: node scripts/ui-pnpm-run.mjs <pnpm-args...>");
  process.exit(1);
}

const result = runPnpm(args, { inherit: false });

if (result.stdout) {
  process.stdout.write(result.stdout);
}

if (result.stderr) {
  process.stderr.write(result.stderr);
}

process.exit(result.status ?? 1);
