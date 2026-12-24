# ACP UI — Personal Control Panel

Local web UI for the Agent Control Plane. **The CLI is the source of truth**; this app only spawns existing repo scripts.

## Docs

- [RESEARCH.md](RESEARCH.md) — stack evaluation
- [DESIGN.md](DESIGN.md) — architecture and API design
- [UI_PLANNING.md](../../docs/planning/UI_PLANNING.md) — milestone summary

## Prerequisites

- Node.js 20+
- Bootstrap completed: `node scripts/bootstrap.mjs`
- WSL Redis (Windows) or Docker Redis

## Run

```powershell
# Option A — start stack from UI (Stack screen → Start stack)
pnpm -F acp-ui dev
# → http://127.0.0.1:3080/stack.html

# Option B — start stack in terminal (CLI fallback)
node scripts/dev.mjs

# UI server (separate terminal if using Option B)
pnpm -F acp-ui dev
```

| Variable | Default | Purpose |
|----------|---------|---------|
| `ACP_UI_PORT` | `3080` | Listen port |
| `ACP_UI_HOST` | `127.0.0.1` | Bind address |

## Screens

| Screen | URL | Action |
|--------|-----|--------|
| Stack | `/stack.html` | Start/stop stack, Redis, dev-up, diagnose, stop+Docker |
| New Task | `/task-new.html` | Submit via `dev-cli task submit` |
| Runs | `/runs.html` | Server runs + UI history |
| Run Detail | `/run-detail.html?runId=…` | Poll status every 2s |
| Logs | `/logs.html` | Tail via `logs.mjs` |
| Tools | `/tools.html` | Bootstrap, tests, typecheck, build-images, env, metrics, integrations |
| Policies | `/policies.html` | Read-only policy YAML |
| Guide | `/guide.html` | HUMAN_ACTIONS checklist |

## CLI fallback

If the UI fails, use the terminal:

```powershell
node scripts/dev.mjs
node scripts/dev-start-detached.mjs   # non-blocking start (same as UI Start)
node scripts/dev-cli.mjs task submit --objective "smoke test"
node scripts/dev-cli.mjs run status <runId>
node scripts/dev-cli.mjs run events <runId>
node scripts/logs.mjs --tail 50 --service control-plane
node scripts/dev-down.mjs
```

## Development

```powershell
pnpm -F acp-ui typecheck
pnpm -F acp-ui test
```

## API (localhost)

| Method | Path | Spawns |
|--------|------|--------|
| GET | `/api/stack/status` | (reads session + health) |
| POST | `/api/stack/start` | `scripts/dev-start-detached.mjs` |
| POST | `/api/stack/stop` | `scripts/dev-down.mjs` |
| POST | `/api/tasks/submit` | `scripts/dev-cli.mjs task submit …` |
| GET | `/api/runs` | reads `data/recent-runs.json` |
| GET | `/api/runs/:id/status` | `dev-cli run status` |
| GET | `/api/runs/:id/events` | `dev-cli run events` |
| GET | `/api/logs` | `scripts/logs.mjs` |
| GET | `/api/config/options` | reads adapters + `config/policies/*.yaml` |
| GET | `/api/stack/diagnose` | `diagnose-startup.mjs --phase ready` |
| POST | `/api/stack/redis-start` | `ui-redis-start.mjs` |
| POST | `/api/runs/clear` | clears local recent-runs.json |
| GET | `/api/runs/server` | `dev-cli run list` |
| POST | `/api/stack/dev-up` | `dev-up.mjs` |
| GET | `/api/env/check` | read-only `.env` presence |
| GET | `/api/control-plane/metrics` | fetch `/metrics` from active session |
| POST | `/api/tools/bootstrap` | `bootstrap.mjs` |
| POST | `/api/tools/test` | `pnpm test` |
| POST | `/api/tools/test-e2e` | `pnpm test:e2e` |
| POST | `/api/tools/typecheck` | `pnpm typecheck` |
| POST | `/api/tools/build-images` | `build-images.mjs` |
