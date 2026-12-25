# Development Guide

Day-to-day workflow for Agent Control Plane local development.

## Prerequisites

- Node.js 24 or 25 (see `.node-version`; CI and Docker use 25) and pnpm 10
- WSL Ubuntu with `redis-server` (Windows) **or** Docker for Redis
- pnpm 10.x preferred (`packageManager` / project-local); no separate global install required when using bootstrap

## First-Time Setup

```powershell
node scripts/bootstrap.mjs
```

Creates `.env` from `.env.example`, installs deps, runs typecheck + tests.

## Daily Workflow

```powershell
# Terminal 1 — full stack
node scripts/dev.mjs

# Terminal 2 — work with tasks
node scripts/dev-cli.mjs task submit --objective "my task"
node scripts/dev-cli.mjs task submit --review-simulation remediate-once --objective "remediation demo"
node scripts/dev-cli.mjs run follow <runId>
# Unattended: queue tasks, then look in once or twice a day (page: /checkin.html of the UI)
node scripts/dev-cli.mjs queue add --owner <owner> --repo <repo> --objective "Add a total" --accept "npm test" --protect tests
node scripts/dev-cli.mjs checkin

# Inspect logs
node scripts/logs.mjs --follow

# Stop
node scripts/dev-down.mjs
```

### Web UI (optional)

Personal control panel — spawns the same scripts as the CLI; use the terminal if the UI breaks.

```powershell
# Terminal 3 — UI (stack can be started from Stack screen or via dev.mjs)
pnpm -F acp-ui dev
# or: npm run dev:ui
# → http://127.0.0.1:3080/stack.html
```

| Screen | Purpose |
|--------|---------|
| Stack | Start/stop stack, Redis, diagnose |
| New Task | Submit tasks |
| Runs | Server run list + UI history |
| Logs | Tail service logs |
| Webhooks | List/replay stored deliveries |
| Tools | Bootstrap, tests, env check |
| Policies | Read-only policy YAML |
| Guide | Human-only setup checklist |

See **[apps/acp-ui/README.md](apps/acp-ui/README.md)** and **[UI_VALIDATION.md](docs/planning/UI_VALIDATION.md)**.

## Environment Variables

| Variable | Default | Purpose |
|----------|---------|---------|
| `ACP_REDIS_URL` | `redis://127.0.0.1:6379` | Redis connection |
| `ACP_HTTP_HOST` | `127.0.0.1` | Control-plane bind host |
| `ACP_HTTP_PORT` | `3000` | Control-plane port |
| `ACP_LOG_FORMAT` | `pretty` (dev) | `pretty` or `json` |
| `ACP_CONFIG_PATH` | `config/app.config.yaml` | App config file path, relative to the project root |
| `ACP_TEST_COMMAND` | (none) | Tests the project that the worker changes. A live local run cannot complete without it |
| `ACP_TEST_TIMEOUT_MS` | `600000` | Time limit for that command |
| `ACP_PERPLEXITY_TIMEOUT_MS` | `120000` | Time limit for one review call |
| `ACP_CONFIG_DIR` | `config` | Folder that contains `policies/`. A missing or invalid policy stops the run |
| `ACP_E2E_HTTP_PORT` | `3099` | E2E test isolated port |
| `ACP_UI_PORT` | `3080` | acp-ui web server port |
| `ACP_UI_HOST` | `127.0.0.1` | acp-ui bind address |

Legacy aliases: `REDIS_URL`, `PORT`, `HOST`.

Copy `.env.example` → `.env` for project-scoped overrides.

## Structured Logging

Logs use `@acp/observability` with context fields:

- `runId`, `taskId`, `jobId`, `correlationId`
- `service` (`control-plane` or `worker`)
- `component` (e.g. `tasks-route`, `queue-worker`)

**Pretty format** (local dev):

```
2026-07-14T05:43:54.469Z [control-plane] INFO task queued {"runId":"...","taskId":"..."}
```

**JSON format** (CI / aggregation): set `ACP_LOG_FORMAT=json`.

## Testing

```powershell
pnpm test          # unit + integration (no Redis required)
pnpm test:e2e      # full stack e2e (requires Redis)
pnpm -w run typecheck
```

E2E uses port `3099` by default to avoid conflicting with `dev.mjs` on port 3000.

## Scripts Reference

| Script | Description |
|--------|-------------|
| `scripts/bootstrap.mjs` | One-time workspace setup |
| `scripts/dev.mjs` | Start full dev stack |
| `scripts/dev-down.mjs` | Stop apps (`--infra` stops Docker) |
| `scripts/dev-up.mjs` | Redis + diagnostics only |
| `scripts/dev-cli.mjs` | Task/run CLI |
| `scripts/logs.mjs` | View/follow captured logs |
| `scripts/diagnose-startup.mjs` | Preflight / ready checks |
| `scripts/e2e-stack.mjs` | E2E harness (used by vitest) |
| `scripts/dev-start-detached.mjs` | Non-blocking stack start (UI / automation) |
| `scripts/ui-redis-start.mjs` | Start WSL Redis (UI Stack screen) |
| `scripts/ui-run-app-detached.mjs` | Start single app detached (UI) |
| `scripts/ui-pnpm-run.mjs` | Run pnpm with captured output (UI Tools) |

Bash wrappers: `dev.sh`, `dev-down.sh`, `logs.sh`.

## Known Issues

1. **Redis via WSL** — Must be running before apps start. `dev-up.mjs` auto-starts via WSL when possible.
2. **Use `127.0.0.1` not `localhost`** — Windows IPv6 resolution can break Redis connects.
3. **WSL Redis 6.0.x** — BullMQ warns preferring 6.2+; acceptable for local dev.
4. **`review-task` queue** — Registered but unused; review runs inline in `run-task` processor.
5. **Scaffold adapters** — `claude-code`, `gemini-cli`, `continue`, `aider` are registered stubs without live backends.

## Config Loading

At startup, apps call `resolveStartupConfiguration()` from `@acp/config-loader`:

- Resolves environment (`ACP_*` vars)
- Verifies `config/app.config.yaml` exists (or `ACP_CONFIG_PATH`)
- Logs config path and presence

Integration credentials use **automatic stub/live switching**:

| Variable | Stub (missing) | Live (set) |
|----------|----------------|------------|
| `ACP_GITHUB_TOKEN` | Internal adapter IDs only | Real GitHub issue dispatch **and** remediation comments |
| `ACP_PERPLEXITY_API_KEY` | Stub approve-with-notes review | Perplexity API review |
| `ACP_GITHUB_WEBHOOK_SECRET` | Unsigned webhooks in dev (default) | Signature verification |
| `ACP_CURSOR_API_KEY` | Stub cursor-agent | Live Cursor SDK agent runs |
| `ACP_CLAUDE_CODE_CLI_COMMAND` | Stub claude-code | Live Claude Code CLI |
| `ACP_GEMINI_CLI_COMMAND` | Stub gemini-cli | Live Gemini CLI |
| `ACP_CONTINUE_CLI_COMMAND` | Stub continue | Live Continue CLI |
| `ACP_AIDER_CLI_COMMAND` | Stub aider | Live Aider CLI |

When you are ready to configure secrets, ask the agent for exact values — it will use **[docs/A3_ENV_SETUP.md](docs/A3_ENV_SETUP.md)** and **[docs/A7_CURSOR_AGENT_SETUP.md](docs/A7_CURSOR_AGENT_SETUP.md)**.

Full policy YAML is enforced at review gate and next-action resolution.

## Milestone status

- **A2–A5:** Complete — see `docs/planning/PROJECT_STATE_A5_COMPLETE.md`
- **A6:** Complete — see `docs/planning/PROJECT_STATE_A6_COMPLETE.md`
- **A7:** Complete — Cursor agent adapter, see `docs/planning/A7_PLANNING.md`
- **A8:** Complete — async adapter polling, see `docs/planning/A8_PLANNING.md` and [DEPLOYMENT.md](DEPLOYMENT.md)
- **A9:** Complete — metrics, k8s, cursor webhooks, see `docs/planning/A9_PLANNING.md`
- **A10:** Complete — container images, Helm chart, see `docs/planning/A10_PLANNING.md` and [DEPLOYMENT.md](DEPLOYMENT.md)
- **A11:** Complete — OTEL tracing, external Redis Helm, GHCR release — see `docs/planning/A11_PLANNING.md`
- **A12:** Complete — OTLP metrics, otel-collector, cosign — see `docs/planning/A12_PLANNING.md`
- **A13:** Complete — log/trace correlation, external OTLP Helm, SBOM — see `docs/planning/A13_PLANNING.md`
- **A14:** Complete — run history API/CLI, GitHub check metadata — see `docs/planning/A14_PLANNING.md`
- **A15:** Complete — scaffold CLI live mode, GitHub check gates — see `docs/planning/A15_PLANNING.md`
- **A16–A18:** Complete — async scaffold CLI, log tail/offsets, required-check allowlist — see `docs/planning/A16_PLANNING.md` … `docs/planning/A18_PLANNING.md`
- **A19–A21:** Complete — webhook dedup/replay + retention — see `docs/planning/A19_PLANNING.md` … `docs/planning/A21_PLANNING.md` and `docs/planning/PROJECT_STATE_A21_COMPLETE.md`
- **A22:** Complete — ship readiness (version `0.2.0`, changelog, human ship checklist) — see `docs/planning/A22_PLANNING.md` and [docs/A22_SHIP_CHECKLIST.md](docs/planning/A22_SHIP_CHECKLIST.md)
- **Handoff:** [PROJECT_HANDOFF_A21.md](docs/planning/PROJECT_HANDOFF_A21.md)

## Quick validation

```powershell
node scripts/bootstrap.mjs
node scripts/dev-up.mjs
pnpm test:e2e
node scripts/dev.mjs
node scripts/dev-cli.mjs task submit --objective "final check"
```
