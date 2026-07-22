# UI-3 — Full System Coverage

**Milestone:** UI-3 Full CLI & ops coverage  
**Status:** Complete (July 2026)  
**Goal:** Cover every script-based workflow; surface read-only system state where no CLI exists.

## Coverage map

| System capability | UI coverage | How |
|-------------------|-------------|-----|
| `dev-start-detached.mjs` | ✅ UI-1 | Stack → Start stack |
| `dev-down.mjs` | ✅ UI-1/3 | Stack → Stop / Stop + Docker |
| `dev-up.mjs` | ✅ UI-3 | Stack → Dev up (infra) |
| `ui-redis-start.mjs` | ✅ UI-2 | Stack → Start Redis |
| `diagnose-startup.mjs` | ✅ UI-2/3 | Stack → Diagnose ready/preflight |
| `dev-cli task submit` | ✅ UI-1 | New Task |
| `dev-cli run status` | ✅ UI-1 | Run Detail |
| `dev-cli run events` | ✅ UI-1/2 | Run Detail timeline |
| `dev-cli run list` | ✅ UI-3 | Runs → Server runs |
| `dev-cli run follow` | ⚠️ Equivalent | Run Detail 2s polling |
| `logs.mjs --tail` | ✅ UI-1 | Logs |
| `logs.mjs --follow` | ⚠️ Equivalent | Logs auto-refresh 2s |
| `bootstrap.mjs` | ✅ UI-3 | Tools → Bootstrap |
| `pnpm test` | ✅ UI-3 | Tools → Unit tests |
| `pnpm test:e2e` | ✅ UI-3 | Tools → E2E tests |
| `pnpm typecheck` | ✅ UI-3 | Tools → Typecheck |
| `build-images.mjs` | ✅ UI-3 | Tools → Build images |
| `.env` presence check | ✅ UI-3 | Tools → Check .env |
| Control-plane `/metrics` | ✅ UI-3 | Tools → Fetch /metrics |
| Local UI run history | ✅ UI-1 | Runs → UI history |

## UI-3 deliverables

- [x] `GET /api/runs/server` — `dev-cli run list`
- [x] `POST /api/stack/dev-up`
- [x] `POST /api/stack/stop` with `{ infra: true }`
- [x] Diagnose preflight phase
- [x] Tools screen (bootstrap, test, e2e, typecheck, build-images)
- [x] `GET /api/env/check`
- [x] `GET /api/control-plane/metrics`
- [x] `scripts/ui-pnpm-run.mjs`
- [x] Validation — see [UI_VALIDATION.md](./UI_VALIDATION.md)

## Superseded by UI-4

Single-app start, policy viewer, human guide, integration status → [UI-4_PLANNING.md](./UI-4_PLANNING.md)

---

**Last updated:** July 2026
