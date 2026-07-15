#!/usr/bin/env node

import { buildRuntimeEnv, readActiveSession } from "./dev-session.mjs";

const TERMINAL_STATES = new Set(["completed", "failed", "cancelled", "escalated"]);

function printUsage() {
  console.log(`Usage:
  node scripts/dev-cli.mjs task submit [options]
  node scripts/dev-cli.mjs run status <runId> [options]
  node scripts/dev-cli.mjs run events <runId> [options]
  node scripts/dev-cli.mjs run follow <runId> [options]
  node scripts/dev-cli.mjs run list [options]

Task submit options:
  --adapter, -a <id>       Worker adapter id (default: copilot-pr)
  --policy, -p <profile>   Policy profile (default: default-review-policy)
  --objective, -o <text>   Task objective (default: Dev CLI task)
  --name, -n <taskId>      Task id (default: task-<timestamp>)
  --owner <name>           Repository owner (default: local)
  --repo <name>            Repository name (default: dev-sandbox)
  --review-simulation <mode>  Stub review mode: remediate-once

Shared options:
  --base-url <url>         Control plane base URL
  --timeout <ms>           Follow timeout (default: 60000)
  --limit <n>              List recent runs (default: 20)
  --help, -h               Show this help
`);
}

function parseFlags(argv) {
  const flags = {
    adapter: "copilot-pr",
    policy: "default-review-policy",
    objective: "Dev CLI task",
    owner: "local",
    repo: "dev-sandbox",
    timeout: 60_000,
    limit: 20
  };
  const positionals = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--help" || arg === "-h") {
      flags.help = true;
      continue;
    }

    if (arg === "--adapter" || arg === "-a") {
      flags.adapter = argv[++index];
      continue;
    }

    if (arg === "--policy" || arg === "-p") {
      flags.policy = argv[++index];
      continue;
    }

    if (arg === "--objective" || arg === "-o") {
      flags.objective = argv[++index];
      continue;
    }

    if (arg === "--name" || arg === "-n") {
      flags.name = argv[++index];
      continue;
    }

    if (arg === "--owner") {
      flags.owner = argv[++index];
      continue;
    }

    if (arg === "--repo") {
      flags.repo = argv[++index];
      continue;
    }

    if (arg === "--review-simulation") {
      flags.reviewSimulation = argv[++index];
      continue;
    }

    if (arg === "--base-url") {
      flags.baseUrl = argv[++index];
      continue;
    }

    if (arg === "--timeout") {
      flags.timeout = Number.parseInt(argv[++index] ?? "60000", 10);
      continue;
    }

    if (arg === "--limit") {
      flags.limit = Number.parseInt(argv[++index] ?? "20", 10);
      continue;
    }

    if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    }

    positionals.push(arg);
  }

  return { flags, positionals };
}

function resolveControlPlaneBaseUrl(flags) {
  if (flags.baseUrl) {
    return flags.baseUrl.replace(/\/$/, "");
  }

  const session = readActiveSession();
  if (session?.httpHost && session?.httpPort) {
    return `http://${session.httpHost}:${session.httpPort}`;
  }

  const env = buildRuntimeEnv();
  return `http://${env.ACP_HTTP_HOST}:${env.ACP_HTTP_PORT}`;
}

async function apiRequest(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, options);
  const body = await response.text();

  let payload;
  try {
    payload = body.length > 0 ? JSON.parse(body) : null;
  } catch {
    payload = body;
  }

  if (!response.ok) {
    const detail = typeof payload === "string" ? payload : JSON.stringify(payload);
    throw new Error(`HTTP ${response.status} for ${path}: ${detail}`);
  }

  return payload;
}

async function ensureControlPlaneReady(baseUrl) {
  try {
    const health = await apiRequest(baseUrl, "/health");
    return health?.status === "ok";
  } catch {
    return false;
  }
}

async function taskSubmit(flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);

  if (!(await ensureControlPlaneReady(baseUrl))) {
    console.error(`[dev-cli] control-plane not reachable at ${baseUrl}`);
    console.error("[dev-cli] start the stack with: node scripts/dev.mjs");
    process.exit(1);
  }

  const taskId = flags.name ?? `task-${Date.now()}`;
  const task = {
    id: taskId,
    objective: flags.objective,
    targetRepository: {
      owner: flags.owner,
      name: flags.repo
    },
    workerAdapterId: flags.adapter,
    policyProfile: flags.policy,
    evidenceRequirements: [],
    constraints: [],
    metadata: {
      source: "dev-cli",
      ...(flags.reviewSimulation ? { reviewSimulation: flags.reviewSimulation } : {})
    }
  };

  const result = await apiRequest(baseUrl, "/tasks", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-correlation-id": taskId
    },
    body: JSON.stringify(task)
  });

  console.log(
    JSON.stringify(
      {
        ...result,
        controlPlane: baseUrl,
        adapterId: flags.adapter,
        policyProfile: flags.policy
      },
      null,
      2
    )
  );
}

async function runStatus(runId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const run = await apiRequest(baseUrl, `/runs/${encodeURIComponent(runId)}`);
  console.log(JSON.stringify(run, null, 2));
}

async function runEvents(runId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const events = await apiRequest(baseUrl, `/runs/${encodeURIComponent(runId)}/events`);
  console.log(JSON.stringify(events, null, 2));
}

async function runList(flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);

  if (!(await ensureControlPlaneReady(baseUrl))) {
    console.error(`[dev-cli] control-plane not reachable at ${baseUrl}`);
    console.error("[dev-cli] start the stack with: node scripts/dev.mjs");
    process.exit(1);
  }

  const limit = Number.isFinite(flags.limit) ? flags.limit : 20;
  const runs = await apiRequest(baseUrl, `/runs?limit=${limit}`);
  console.log(JSON.stringify(runs, null, 2));
}

async function runFollow(runId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const intervalMs = 1500;
  const startedAt = Date.now();
  let lastState;

  console.log(`[dev-cli] following run ${runId} at ${baseUrl}`);

  while (Date.now() - startedAt < flags.timeout) {
    const run = await apiRequest(baseUrl, `/runs/${encodeURIComponent(runId)}`);

    if (run.state !== lastState) {
      console.log(`${new Date().toISOString()} state=${run.state}`);
      lastState = run.state;
    }

    if (TERMINAL_STATES.has(run.state)) {
      console.log(JSON.stringify(run, null, 2));
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  console.error(`[dev-cli] follow timed out after ${flags.timeout}ms`);
  process.exit(1);
}

async function main() {
  const { flags, positionals } = parseFlags(process.argv.slice(2));

  if (flags.help || positionals.length === 0) {
    printUsage();
    process.exit(flags.help ? 0 : 1);
  }

  const [command, subcommand, ...rest] = positionals;

  try {
    if (command === "task" && subcommand === "submit") {
      await taskSubmit(flags);
      return;
    }

    if (command === "run" && subcommand === "status") {
      const runId = rest[0];
      if (!runId) {
        throw new Error("run status requires a runId");
      }

      await runStatus(runId, flags);
      return;
    }

    if (command === "run" && subcommand === "events") {
      const runId = rest[0];
      if (!runId) {
        throw new Error("run events requires a runId");
      }

      await runEvents(runId, flags);
      return;
    }

    if (command === "run" && subcommand === "list") {
      await runList(flags);
      return;
    }

    if (command === "run" && subcommand === "follow") {
      const runId = rest[0];
      if (!runId) {
        throw new Error("run follow requires a runId");
      }

      await runFollow(runId, flags);
      return;
    }

    printUsage();
    process.exit(1);
  } catch (error) {
    console.error(`[dev-cli] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

void main();
