#!/usr/bin/env node

/**
 * Start Redis for local dev (Windows WSL path). Used by acp-ui Stack screen.
 * Does not start control-plane or worker. See dev-up.mjs for full infra bootstrap.
 */

import { ensureRedisReachable, redisEnsureHint } from "./redis-local.mjs";

async function main() {
  const result = await ensureRedisReachable({
    log: (message) => console.error(message)
  });

  if (!result.ok) {
    console.error(`[ui-redis-start] ${result.message}`);
    for (const hint of redisEnsureHint()) {
      console.error(`[ui-redis-start] ${hint}`);
    }
    process.exit(1);
  }

  console.log(JSON.stringify({ ok: true, message: result.message, steps: result.steps }));
}

void main().catch((error) => {
  console.error(`[ui-redis-start] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
