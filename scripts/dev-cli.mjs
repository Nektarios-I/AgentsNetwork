#!/usr/bin/env node

import { buildRuntimeEnv, readActiveSession, sessionBaseUrl } from "./dev-session.mjs";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { format_check_in } from "./check-in-text.mjs";
import { isTerminalRunState, TERMINAL_STATES } from "./dev-cli-terminal.mjs";

export { isTerminalRunState, TERMINAL_STATES };

function printUsage() {
  console.log(`Usage:
  node scripts/dev-cli.mjs task submit [options]
  node scripts/dev-cli.mjs run status <runId> [options]
  node scripts/dev-cli.mjs run events <runId> [options]
  node scripts/dev-cli.mjs run follow <runId> [options]
  node scripts/dev-cli.mjs run logs <runId> [options]
  node scripts/dev-cli.mjs run list [options]
  node scripts/dev-cli.mjs run cancel <runId>
  node scripts/dev-cli.mjs run resume <runId>
  node scripts/dev-cli.mjs run usage <runId>
  node scripts/dev-cli.mjs run usage report <runId>
  node scripts/dev-cli.mjs run approvals list [runId]
  node scripts/dev-cli.mjs run approvals get <approvalId>
  node scripts/dev-cli.mjs run approvals decide <approvalId> --decision <value> [options]
  node scripts/dev-cli.mjs run questions list [runId]
  node scripts/dev-cli.mjs run questions get <requestId>
  node scripts/dev-cli.mjs run questions respond <requestId> --action <value> [options]
  node scripts/dev-cli.mjs attention list
  node scripts/dev-cli.mjs checkin [--hours <n>] [--json]
  node scripts/dev-cli.mjs queue add --objective <text> --accept <command> [options]
  node scripts/dev-cli.mjs queue list
  node scripts/dev-cli.mjs queue remove <queueId>
  node scripts/dev-cli.mjs queue deliver <runId>
  node scripts/dev-cli.mjs policy inspect <policyProfile>
  node scripts/dev-cli.mjs webhook list [options]
  node scripts/dev-cli.mjs webhook replay <deliveryId> [options]

Task submit options:
  --adapter, -a <id>       Worker adapter id (default: cursor-agent)
  --policy, -p <profile>   Policy profile (default: local-dev-policy)
  --objective, -o <text>   Task objective (default: Dev CLI task)
  --name, -n <taskId>      Task id (default: task-<timestamp>)
  --owner <name>           Repository owner (default: local)
  --repo <name>            Repository name (default: dev-sandbox)
  --risk-tier <tier>       low|medium|high|critical (default: policy/medium)
  --review-simulation <mode>  Stub review mode: remediate-once

Queue add options (also --adapter, --policy, --owner, --repo and --risk-tier):
  --accept <command>       Must succeed for the work to be accepted; ACP runs it. Repeatable
  --protect <path>         File or folder the worker must not change. Repeatable
  --after <queueId>        Start from the result of this task, once it finished
  --ref <commit>           Start from this commit or branch

Approval decide options:
  --decision <value>       approve|reject|request_changes|cancel
  --comment <text>         Optional human comment
  --decided-by <name>      Actor label (default: human)

Question respond options:
  --action <value>         answer|defer|reject|complete_manual
  --answer-text <text>     Clarification answer
  --option-id <id>         Selected option id
  --secret-ref <name>      Env var / secret reference only (never raw secret)
  --attestation <text>     Manual completion attestation
  --comment <text>         Optional comment
  --responded-by <name>    Actor label (default: human)

Shared options:
  --base-url <url>         Control plane base URL
  --timeout <ms>           Follow timeout (default: 60000)
  --limit <n>              List recent runs (default: 20)
  --json                   Machine-readable JSON (default for most commands)
  --no-json                Human-readable output for supported commands
  --source <name>          Filter webhook deliveries: github or cursor
  --logs                   Stream adapter stdout/stderr while following
  --log-stream <name>      Log stream: stdout, stderr, or both (default: stdout)
  --offset <n>             Log tail byte offset (default: 0)
  --help, -h               Show this help
`);
}

function parseFlags(argv) {
  const flags = {
    adapter: "cursor-agent",
    policy: "local-dev-policy",
    objective: "Dev CLI task",
    owner: process.env.ACP_GITHUB_DEFAULT_OWNER?.trim() || "local",
    repo: process.env.ACP_GITHUB_DEFAULT_REPO?.trim() || "dev-sandbox",
    timeout: 60_000,
    limit: 20,
    logStream: "stdout",
    offset: 0,
    explicitOffset: false,
    source: undefined,
    decidedBy: "human",
    respondedBy: "human",
    json: true,
    accept: [],
    protect: []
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

    if (arg === "--risk-tier") {
      flags.riskTier = argv[++index];
      continue;
    }

    if (arg === "--decision") {
      flags.decision = argv[++index];
      continue;
    }

    if (arg === "--action") {
      flags.action = argv[++index];
      continue;
    }

    if (arg === "--comment") {
      flags.comment = argv[++index];
      continue;
    }

    if (arg === "--answer-text") {
      flags.answerText = argv[++index];
      continue;
    }

    if (arg === "--option-id") {
      flags.optionId = argv[++index];
      continue;
    }

    if (arg === "--secret-ref") {
      flags.secretRef = argv[++index];
      continue;
    }

    if (arg === "--attestation") {
      flags.attestation = argv[++index];
      continue;
    }

    if (arg === "--decided-by") {
      flags.decidedBy = argv[++index];
      continue;
    }

    if (arg === "--responded-by") {
      flags.respondedBy = argv[++index];
      continue;
    }

    if (arg === "--narrower-scope") {
      flags.narrowerScope = argv[++index];
      continue;
    }

    if (arg === "--environment") {
      flags.environment = argv[++index];
      continue;
    }

    if (arg === "--one-iteration-only") {
      flags.oneIterationOnly = true;
      continue;
    }

    if (arg === "--read-only-mode") {
      flags.readOnlyMode = true;
      continue;
    }

    if (arg === "--confirm-before-external-action") {
      flags.confirmBeforeExternalAction = true;
      continue;
    }

    if (arg === "--accept" || arg === "--protect") {
      const value = argv[++index];
      if (!value) {
        throw new Error(`${arg} requires a value`);
      }
      flags[arg.slice(2)].push(value);
      continue;
    }

    if (arg === "--after" || arg === "--ref" || arg === "--hours") {
      flags[arg.slice(2)] = argv[++index];
      continue;
    }

    if (arg === "--json") {
      flags.explicitJson = true;
      flags.json = true;
      continue;
    }

    if (arg === "--no-json") {
      flags.json = false;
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

    if (arg === "--source") {
      flags.source = argv[++index];
      continue;
    }

    if (arg === "--logs") {
      flags.logs = true;
      continue;
    }

    if (arg === "--log-stream") {
      flags.logStream = argv[++index] ?? "stdout";
      continue;
    }

    if (arg === "--offset") {
      flags.offset = Number.parseInt(argv[++index] ?? "0", 10);
      flags.explicitOffset = true;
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

  const sessionUrl = sessionBaseUrl(readActiveSession());
  if (sessionUrl) {
    return sessionUrl;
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
    ...(flags.riskTier ? { risk_tier: flags.riskTier } : {}),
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

async function pollRunLogs(baseUrl, runId, flags, offsets) {
  const streams =
    flags.logStream === "both" || flags.logStream === "all"
      ? ["stdout", "stderr"]
      : [flags.logStream === "stderr" ? "stderr" : "stdout"];

  for (const stream of streams) {
    const offsetQuery = flags.explicitOffset
      ? `&offset=${offsets[stream] ?? flags.offset ?? 0}`
      : "";
    const payload = await apiRequest(
      baseUrl,
      `/runs/${encodeURIComponent(runId)}/logs?stream=${encodeURIComponent(stream)}${offsetQuery}`
    );

    if (payload?.content) {
      process.stdout.write(payload.content);
    }

    if (Number.isFinite(payload?.nextOffset)) {
      offsets[stream] = payload.nextOffset;
    }
  }
}

async function runLogs(runId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const offsets = {
    stdout: flags.offset ?? 0,
    stderr: flags.offset ?? 0
  };

  if (flags.logs) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < flags.timeout) {
      await pollRunLogs(baseUrl, runId, flags, offsets);
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }

    return;
  }

  await pollRunLogs(baseUrl, runId, flags, offsets);
  console.log("");
}

async function runFollow(runId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const intervalMs = 1500;
  const startedAt = Date.now();
  let lastState;
  const logOffsets = {
    stdout: 0,
    stderr: 0
  };

  console.log(`[dev-cli] following run ${runId} at ${baseUrl}${flags.logs ? " (with logs)" : ""}`);

  while (Date.now() - startedAt < flags.timeout) {
    const run = await apiRequest(baseUrl, `/runs/${encodeURIComponent(runId)}`);

    if (flags.logs) {
      await pollRunLogs(baseUrl, runId, flags, logOffsets);
    }

    if (run.state !== lastState) {
      console.log(`${new Date().toISOString()} state=${run.state}`);
      lastState = run.state;
    }

    if (isTerminalRunState(run.state)) {
      if (flags.logs) {
        await pollRunLogs(baseUrl, runId, flags, logOffsets);
      }

      console.log(JSON.stringify(run, null, 2));
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  console.error(`[dev-cli] follow timed out after ${flags.timeout}ms`);
  process.exit(1);
}

async function webhookList(flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const limit = Number.isFinite(flags.limit) ? flags.limit : 20;
  const sourceQuery = flags.source ? `&source=${encodeURIComponent(flags.source)}` : "";
  const result = await apiRequest(baseUrl, `/webhooks/deliveries?limit=${limit}${sourceQuery}`);
  console.log(JSON.stringify(result, null, 2));
}

async function webhookReplay(deliveryId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const result = await apiRequest(
    baseUrl,
    `/webhooks/replay/${encodeURIComponent(deliveryId)}`,
    { method: "POST" }
  );
  console.log(JSON.stringify(result, null, 2));
}

async function runCancel(runId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const result = await apiRequest(baseUrl, `/runs/${encodeURIComponent(runId)}/cancel`, {
    method: "POST"
  });
  console.log(JSON.stringify(result, null, 2));
}

async function runResume(runId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const result = await apiRequest(baseUrl, `/runs/${encodeURIComponent(runId)}/resume`, {
    method: "POST"
  });
  console.log(JSON.stringify(result, null, 2));
}

async function runUsage(runId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const result = await apiRequest(baseUrl, `/runs/${encodeURIComponent(runId)}/usage`);
  console.log(JSON.stringify(result, null, 2));
}

async function runUsageReport(runId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const result = await apiRequest(baseUrl, `/runs/${encodeURIComponent(runId)}/usage`);
  if (flags.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const aggregate = result?.aggregate ?? {};
  const budget = result?.budget_status ?? {};
  const honesty = result?.honesty?.note ?? "Usage may be incomplete if provider usage is unavailable.";
  console.log(`run_id: ${result?.runId ?? runId}`);
  console.log(`requests: ${aggregate.request_count ?? 0}`);
  console.log(
    `tokens: ${
      typeof aggregate.total_tokens === "number" ? aggregate.total_tokens : "unavailable"
    }`
  );
  console.log(
    `cost_usd: ${typeof aggregate.cost_usd === "number" ? aggregate.cost_usd : "unavailable"}`
  );
  console.log(`budget_state: ${budget?.enabled ? budget?.state : "disabled"}`);
  console.log(`honesty: ${honesty}`);
}

function resolvePolicyPath(policyProfile) {
  return resolve(process.cwd(), "config", "policies", `${policyProfile}.yaml`);
}

async function policyInspect(policyProfile, flags) {
  const profile = (policyProfile ?? "").trim();
  if (!profile) {
    throw new Error("policy inspect requires a policy profile id");
  }
  const policyPath = resolvePolicyPath(profile);
  if (!existsSync(policyPath)) {
    throw new Error(`Policy profile not found: ${profile}`);
  }
  const content = readFileSync(policyPath, "utf8");
  if (flags.json) {
    console.log(
      JSON.stringify(
        {
          policyProfile: profile,
          path: policyPath,
          content
        },
        null,
        2
      )
    );
    return;
  }
  console.log(content);
}

async function approvalsList(runId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const path = runId
    ? `/runs/${encodeURIComponent(runId)}/approvals`
    : `/approvals?open=1&limit=${flags.limit ?? 50}`;
  console.log(JSON.stringify(await apiRequest(baseUrl, path), null, 2));
}

async function approvalsGet(approvalId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  console.log(
    JSON.stringify(await apiRequest(baseUrl, `/approvals/${encodeURIComponent(approvalId)}`), null, 2)
  );
}

async function approvalsDecide(approvalId, flags) {
  if (!flags.decision) {
    throw new Error("--decision is required");
  }

  const constraints = {};
  if (flags.oneIterationOnly) constraints.one_iteration_only = true;
  if (flags.readOnlyMode) constraints.read_only_mode = true;
  if (flags.confirmBeforeExternalAction) constraints.confirm_before_external_action = true;
  if (flags.narrowerScope) constraints.narrower_scope = flags.narrowerScope;
  if (flags.environment) constraints.environment = flags.environment;

  const body = {
    decision: flags.decision,
    comment: flags.comment,
    decided_by: flags.decidedBy,
    ...(Object.keys(constraints).length > 0 ? { constraints } : {})
  };

  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const result = await apiRequest(baseUrl, `/approvals/${encodeURIComponent(approvalId)}/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  console.log(JSON.stringify(result, null, 2));
}

async function questionsList(runId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const path = runId
    ? `/runs/${encodeURIComponent(runId)}/human-requests`
    : `/human-requests?open=1&limit=${flags.limit ?? 50}`;
  console.log(JSON.stringify(await apiRequest(baseUrl, path), null, 2));
}

async function questionsGet(requestId, flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  console.log(
    JSON.stringify(
      await apiRequest(baseUrl, `/human-requests/${encodeURIComponent(requestId)}`),
      null,
      2
    )
  );
}

async function questionsRespond(requestId, flags) {
  if (!flags.action) {
    throw new Error("--action is required");
  }

  const body = {
    action: flags.action,
    selected_option_id: flags.optionId,
    answer_text: flags.answerText,
    secret_ref: flags.secretRef,
    completion_attestation: flags.attestation,
    comment: flags.comment,
    responded_by: flags.respondedBy
  };

  const baseUrl = resolveControlPlaneBaseUrl(flags);
  const result = await apiRequest(
    baseUrl,
    `/human-requests/${encodeURIComponent(requestId)}/respond`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }
  );
  console.log(JSON.stringify(result, null, 2));
}

async function attentionList(flags) {
  const baseUrl = resolveControlPlaneBaseUrl(flags);
  console.log(
    JSON.stringify(
      await apiRequest(baseUrl, `/attention?limit=${flags.limit ?? 50}`),
      null,
      2
    )
  );
}

async function checkIn(flags) {
  const hours = flags.hours ? `?hours=${encodeURIComponent(flags.hours)}` : "";
  const result = await apiRequest(resolveControlPlaneBaseUrl(flags), `/check-in${hours}`);
  console.log(flags.explicitJson ? JSON.stringify(result, null, 2) : format_check_in(result));
}

async function queueCommand(subcommand, id, flags) {
  const request = (path, options) => apiRequest(resolveControlPlaneBaseUrl(flags), path, options);
  const requireId = (name) => {
    if (!id) {
      throw new Error(`queue ${subcommand} requires a ${name}`);
    }
    return encodeURIComponent(id);
  };

  let result;
  if (subcommand === "add") {
    if (flags.accept.length === 0) {
      throw new Error("queue add requires at least one --accept <command> that decides whether the work is accepted");
    }
    result = await request("/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        objective: flags.objective,
        acceptance_commands: flags.accept,
        protected_paths: flags.protect.length > 0 ? flags.protect : undefined,
        after: flags.after,
        ref: flags.ref,
        owner: flags.owner,
        repo: flags.repo,
        adapter: flags.adapter,
        policy: flags.policy,
        risk_tier: flags.riskTier
      })
    });
  } else if (subcommand === "list") {
    result = await request("/queue");
  } else if (subcommand === "remove") {
    result = await request(`/queue/${requireId("queueId")}`, { method: "DELETE" });
  } else if (subcommand === "deliver") {
    result = await request(`/runs/${requireId("runId")}/deliver`, { method: "POST" });
  } else {
    throw new Error("queue supports: add, list, remove, deliver");
  }
  console.log(JSON.stringify(result, null, 2));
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

    if (command === "attention" && subcommand === "list") {
      await attentionList(flags);
      return;
    }

    if (command === "checkin") {
      await checkIn(flags);
      return;
    }

    if (command === "queue") {
      await queueCommand(subcommand, rest[0], flags);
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

    if (command === "run" && subcommand === "logs") {
      const runId = rest[0];
      if (!runId) {
        throw new Error("run logs requires a runId");
      }

      await runLogs(runId, flags);
      return;
    }

    if (command === "run" && subcommand === "cancel") {
      const runId = rest[0];
      if (!runId) {
        throw new Error("run cancel requires a runId");
      }
      await runCancel(runId, flags);
      return;
    }

    if (command === "run" && subcommand === "resume") {
      const runId = rest[0];
      if (!runId) {
        throw new Error("run resume requires a runId");
      }
      await runResume(runId, flags);
      return;
    }

    if (command === "run" && subcommand === "usage") {
      const actionOrRunId = rest[0];
      if (actionOrRunId === "report") {
        const runId = rest[1];
        if (!runId) {
          throw new Error("run usage report requires a runId");
        }
        await runUsageReport(runId, flags);
        return;
      }
      if (!actionOrRunId) {
        throw new Error("run usage requires a runId");
      }
      await runUsage(actionOrRunId, flags);
      return;
    }

    if (command === "policy" && subcommand === "inspect") {
      await policyInspect(rest[0], flags);
      return;
    }

    if (command === "run" && subcommand === "approvals") {
      const action = rest[0];
      if (action === "list") {
        await approvalsList(rest[1], flags);
        return;
      }
      if (action === "get") {
        if (!rest[1]) throw new Error("run approvals get requires approvalId");
        await approvalsGet(rest[1], flags);
        return;
      }
      if (action === "decide") {
        if (!rest[1]) throw new Error("run approvals decide requires approvalId");
        await approvalsDecide(rest[1], flags);
        return;
      }
      throw new Error("run approvals requires list|get|decide");
    }

    if (command === "run" && subcommand === "questions") {
      const action = rest[0];
      if (action === "list") {
        await questionsList(rest[1], flags);
        return;
      }
      if (action === "get") {
        if (!rest[1]) throw new Error("run questions get requires requestId");
        await questionsGet(rest[1], flags);
        return;
      }
      if (action === "respond") {
        if (!rest[1]) throw new Error("run questions respond requires requestId");
        await questionsRespond(rest[1], flags);
        return;
      }
      throw new Error("run questions requires list|get|respond");
    }

    if (command === "webhook" && subcommand === "list") {
      await webhookList(flags);
      return;
    }

    if (command === "webhook" && subcommand === "replay") {
      const deliveryId = rest[0];
      if (!deliveryId) {
        throw new Error("webhook replay requires a deliveryId");
      }

      await webhookReplay(deliveryId, flags);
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
