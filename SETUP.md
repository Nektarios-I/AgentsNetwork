# Setup and Smoke Tests

## Self-Contained Project Environment

This repository uses a **project-local toolchain** so it does not depend on global `pnpm`, `corepack`, or Docker being installed on your machine.

- **Node**: LTS v20+ recommended (see `.node-version`)
- **pnpm**: installed into `node_modules` via root devDependency — no global install required
- **Redis**: WSL `redis-server` (Windows) or Docker Compose (optional fallback)
- **Config**: copy `.env.example` → `.env` (gitignored, project-scoped)

### Windows + WSL (recommended on this machine)

WSL Ubuntu is used as the isolated infrastructure layer for Redis. Node apps can run on Windows and connect to `redis://127.0.0.1:6379` through WSL port forwarding.

## One-Command Bootstrap

```powershell
node scripts/bootstrap.mjs
```

This will:

1. Create `.env` from `.env.example` if missing
2. Install dependencies with project-local pnpm
3. Run smoke, typecheck, and tests
4. Run startup preflight diagnostics

## Start Full Dev Stack (recommended)

One command starts Redis (if needed), control-plane, and worker with log capture:

```powershell
node scripts/dev.mjs
```

This will:

1. Run infrastructure checks and ensure Redis is reachable
2. Start control-plane and worker in the background
3. Write logs under `logs/dev-<timestamp>/`
4. Wait for the health endpoint
5. Keep running until you press Ctrl+C (graceful shutdown)

### Stack management

```powershell
node scripts/dev-down.mjs          # stop apps, keep Redis running
node scripts/dev-down.mjs --infra  # also stop Docker Compose services
node scripts/logs.mjs              # show recent logs
node scripts/logs.mjs --follow     # follow live logs
```

### Task CLI

With the dev stack running:

```powershell
node scripts/dev-cli.mjs task submit --objective "smoke test"
node scripts/dev-cli.mjs run status <runId>
node scripts/dev-cli.mjs run events <runId>
node scripts/dev-cli.mjs run follow <runId>
```

The CLI auto-detects the control-plane URL from the active `dev.mjs` session, or falls back to `.env` / defaults.

Bash equivalents (WSL/Git Bash):

```bash
bash scripts/dev.sh
bash scripts/dev-down.sh
bash scripts/logs.sh --follow
```

## Start Infrastructure Only

```powershell
node scripts/dev-up.mjs
```

On Windows, this will try WSL `redis-server` first, then Docker Compose as a fallback.

## Run Apps Manually

Use separate terminals if you prefer manual control:

```powershell
node scripts/run-app.mjs control-plane
node scripts/run-app.mjs worker
```

Or via npm scripts (also use project-local pnpm internally):

```powershell
node scripts/bootstrap.mjs   # once
node scripts/dev-up.mjs      # ensure Redis
npm run dev:control-plane
npm run dev:worker
```

## Verify Health

```powershell
curl http://127.0.0.1:3000/health
```

Expected: `{"status":"ok","timestamp":"..."}`

## Diagnostics

```powershell
node scripts/diagnose-startup.mjs -- --phase preflight
node scripts/diagnose-startup.mjs -- --phase ready
```

Preflight checks: Node, project-local pnpm, HTTP port.  
Ready checks: above + Redis connectivity.

Docker and global pnpm are **optional** — warnings only.

## End-to-End Test

Requires Redis (same as the dev stack). Uses isolated port `3099` by default.

```powershell
node scripts/dev-up.mjs
pnpm test:e2e
```

The e2e test starts its own control-plane and worker, submits a task, polls until a terminal run state, and validates recorded events.

Unit/integration tests remain separate:

```powershell
pnpm test
```

## WSL-Only Workflow (alternative)

Run the full stack inside WSL for Linux-native scripts:

```bash
cd /mnt/c/path/to/AgentsNetwork
node scripts/bootstrap.mjs
node scripts/dev-up.mjs
node scripts/run-app.mjs control-plane   # terminal 1
node scripts/run-app.mjs worker          # terminal 2
```

## Documentation

- **[ENVIRONMENT.md](docs/planning/ENVIRONMENT.md)** — Environment overview
- **[AGENTS.md](AGENTS.md)** — Operating rules
- **[A2_PLANNING.md](docs/planning/A2_PLANNING.md)** — Current milestone plan

## Troubleshooting

**`pnpm` not recognized globally**  
Use `node scripts/bootstrap.mjs` — it uses `node_modules/.bin/pnpm` automatically.

**Redis not reachable on Windows**  
```powershell
wsl -e bash -lc "sudo service redis-server start"
redis-cli ping   # inside WSL should return PONG
```

**Typecheck fails after partial edits**  
```powershell
node scripts/bootstrap.mjs
```
