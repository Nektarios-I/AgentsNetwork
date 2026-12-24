#!/usr/bin/env node

/** Run the E2E suite against ACP_E2E_REDIS_URL, or a throwaway Redis if it is not set. */

import { spawn } from "node:child_process";
import { join } from "node:path";
import { getProjectRoot } from "./resolve-pnpm.mjs";
import { startThrowawayRedis } from "./test-redis.mjs";

const provided = process.env.ACP_E2E_REDIS_URL?.trim();
const redis = provided ? { url: provided, source: "ACP_E2E_REDIS_URL", stop: () => {} } : await startThrowawayRedis();
console.log(`[e2e] Redis: ${redis.url} (${redis.source})`);

const vitest = join(getProjectRoot(), "node_modules", "vitest", "vitest.mjs");
const args = ["run", "tests/e2e", "--no-file-parallelism", ...process.argv.slice(2)];
const child = spawn(process.execPath, [vitest, ...args], {
  cwd: getProjectRoot(),
  stdio: "inherit",
  env: { ...process.env, ACP_E2E_REDIS_URL: redis.url }
});

child.on("exit", (code) => {
  redis.stop();
  process.exit(code ?? 1);
});
