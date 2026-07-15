# UI-2 — Operational Hardening

**Milestone:** UI-2 Operational Hardening  
**Status:** Complete (July 2026)  
**Builds on:** [UI_PLANNING.md](./UI_PLANNING.md) (UI-1 complete)

## Motivation

UI-1 delivered the full CLI bridge and five screens. Phase 4 validation exposed one real pain point: **WSL Redis can drop mid-session**, causing run status polling and control-plane reads to fail with opaque errors. UI-2 focuses on making daily personal use smoother without breaking UI-1 constraints.

## Constraints (unchanged)

- CLI remains source of truth
- No changes to control-plane, worker, packages, or core scripts
- Allowed: `apps/acp-ui/*`, new `scripts/ui-*.mjs` glue only
- All actions still spawn repo scripts where possible

## UI-2 scope

| # | Feature | Status | Notes |
|---|---------|--------|-------|
| 1 | **Start Redis** button on Stack | ✅ Done | `scripts/ui-redis-start.mjs` + `POST /api/stack/redis-start` |
| 2 | **Run diagnose** on Stack | ✅ Done | `GET /api/stack/diagnose` → `diagnose-startup.mjs --phase ready` |
| 3 | **Log auto-refresh** | ✅ Done | Poll `/api/logs` every 2s (non-blocking alternative to `logs.mjs --follow`) |
| 4 | **Resilient run polling** | ✅ Done | Retry + Redis hint in run detail |
| 5 | **Clear recent runs** | ✅ Done | `POST /api/runs/clear` |
| 6 | Run detail event timeline UI | ✅ Done | Table + raw JSON; auto-load on terminal |
| 7 | `dev-cli run follow` wrapper | ⏭ Skipped | 2s polling covers same use case; `follow` blocks CLI |
| 8 | Copy runId / command buttons | ✅ Done | Run detail + runs list |
| 9 | Stack page: bootstrap hint | ✅ Done | Static callout with `node scripts/bootstrap.mjs` |
| 10 | UI-2 validation on Windows | ✅ Done | See below |

## New glue script

```powershell
node scripts/ui-redis-start.mjs   # WSL redis-server start + ping check
```

## New API routes

| Method | Path | Spawns |
|--------|------|--------|
| GET | `/api/stack/diagnose` | `diagnose-startup.mjs --phase ready` |
| POST | `/api/stack/redis-start` | `ui-redis-start.mjs` |
| POST | `/api/runs/clear` | (local JSON only) |

## Validation checklist (UI-2)

| Check | Result |
|-------|--------|
| Stack → Start Redis | Pass (via `ui-redis-start.mjs`) |
| Stack → Run diagnose | Pass |
| Logs → Auto-refresh | Implemented (2s poll) |
| Run detail resilient polling | Pass |
| Runs → Clear history | Pass |
| Event timeline + copy buttons | Implemented |
| `pnpm -F acp-ui test` | 14/14 |
| Core CLI unchanged | Pass |

## UI-3+ (future, not scheduled)

- Read-only env/integration checklist (`.env` key presence, no values)
- Adapter submit presets
- Webhook tunnel status
- Single-page layout (optional)

---

**Last updated:** July 2026
