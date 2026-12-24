# UI-1 — Personal Control Panel

**Milestone:** UI-1 Personal Control Panel  
**Status:** UI-1 through UI-4 complete (July 2026)  
**App location:** `apps/acp-ui/`

## Goal

A simple, personal-use web UI that makes the existing Agent Control Plane easier to operate **without replacing the CLI**. The CLI remains the source of truth and fallback if the UI breaks.

## Non-negotiable constraints

- **No changes** to control-plane, worker, packages, or core scripts (`dev-cli.mjs`, `dev.mjs`, `dev-down.mjs`, processors, routes, contracts)
- **Allowed additions only:** `apps/acp-ui/` and optional `scripts/ui-*.mjs` / `scripts/dev-start-detached.mjs` glue
- **All actions** spawn exact CLI commands — no direct Redis, no importing worker/control-plane internals
- Personal, utilitarian, Windows-first, no auth

## Stack decision

**Fastify + static HTML + vanilla JS** (see [apps/acp-ui/RESEARCH.md](../../apps/acp-ui/RESEARCH.md))

Rejected: Vite (unnecessary build pipeline), Preact/React (over-engineered), Electron/Tauri (overkill).

## Architecture

CLI Bridge pattern — see [apps/acp-ui/DESIGN.md](../../apps/acp-ui/DESIGN.md).

```
Browser → acp-ui (3080) → spawn node scripts/*.mjs → existing ACP stack
```

## Screens (v1)

| Screen | Purpose |
|--------|---------|
| Stack | Start / stop / status |
| New Task | Form → `dev-cli task submit` |
| Runs | Local recent-runs list |
| Run Detail | Poll status, events, link to logs |
| Logs | Tail via `logs.mjs` |

## Deliverables

| Item | Path | Status |
|------|------|--------|
| Research | `apps/acp-ui/RESEARCH.md` | ✅ Done |
| Design | `apps/acp-ui/DESIGN.md` | ✅ Done |
| Scaffold | `apps/acp-ui/` package | ✅ Done |
| Implementation | API routes + pages | ✅ Done |
| Glue script | `scripts/dev-start-detached.mjs` | ✅ Done |
| Planning doc | `UI_PLANNING.md` | ✅ This file |

## How to run (current scaffold)

```powershell
# From repo root — bootstrap if needed
node scripts/bootstrap.mjs

# Stack (separate terminal — UI cannot replace this yet until Stack screen is built)
node scripts/dev.mjs

# UI dev server (scaffold — health + static placeholder only)
pnpm -F acp-ui dev
# → http://127.0.0.1:3080/health
# → http://127.0.0.1:3080/

# Tests
pnpm -F acp-ui test
```

**CLI fallback (always):**

```powershell
node scripts/dev-cli.mjs task submit --objective "smoke test"
node scripts/dev-cli.mjs run status <runId>
node scripts/dev-down.mjs
```

## Environment

| Variable | Default | Purpose |
|----------|---------|---------|
| `ACP_UI_PORT` | `3080` | UI server port |

## Phase checklist

- [x] Phase 0 — Research (`RESEARCH.md`)
- [x] Phase 1 — Design (`DESIGN.md`)
- [x] Phase 2 — API routes + static pages + `dev-start-detached.mjs`
- [x] Phase 3 — UX (nav, polling, error panels)
- [x] Phase 4 — Full validation checklist

## Phase 4 validation (completed)

| Check | Result |
|-------|--------|
| UI start stack (`POST /api/stack/start`) | Pass |
| UI submit task | Pass — run `run-1784106997883-v0gxxws` → `completed` |
| UI poll status / events | Pass (after Redis stabilized) |
| UI logs | Pass |
| UI stop stack | Pass |
| CLI `dev-start-detached.mjs` | Pass |
| CLI `dev-cli task submit` | Pass |
| CLI `dev-down.mjs` | Pass |
| `pnpm -F acp-ui test` | 11/11 |
| `node scripts/resolve-pnpm.mjs test` | Pass |
| `node scripts/resolve-pnpm.mjs run test:e2e` | Pass |

**Note:** WSL Redis briefly dropped mid-run (`ECONNREFUSED 127.0.0.1:6379`); run status failed until Redis was restarted. This is an environment/infra issue, not a UI bug. Ensure Redis stays up: `wsl -e bash -lc "sudo service redis-server start"`.

---

**Last updated:** July 2026

---

## UI-2 — Operational Hardening (complete)

See **[UI-2_PLANNING.md](UI-2_PLANNING.md)** — Redis start, diagnose, log auto-refresh, event timeline, copy buttons, bootstrap hint.

## UI-3 — Full system coverage (complete)

See **[UI-3_PLANNING.md](UI-3_PLANNING.md)** — server run list, Tools screen, bootstrap/tests, env check, metrics.

## UI-4 — Remaining system surface (complete)

See **[UI-4_PLANNING.md](UI-4_PLANNING.md)** — single-app start, policies viewer, human actions guide, integration status.

## Validation

See **[UI_VALIDATION.md](UI_VALIDATION.md)** for automated and manual checklist.
