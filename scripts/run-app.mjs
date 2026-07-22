#!/usr/bin/env node

import { runPnpm } from "./resolve-pnpm.mjs";

const app = process.argv[2];

if (!app || !["control-plane", "worker"].includes(app)) {
  console.error("Usage: node scripts/run-app.mjs <control-plane|worker>");
  process.exit(1);
}

const filter = app === "control-plane" ? "apps-control-plane" : "apps-worker";
const result = runPnpm(["-F", filter, "run", "dev"], { inherit: true });
process.exit(result.status ?? 1);
