# Project State: Milestone A2 Complete

**Date:** 2026-07-14  
**Branch:** `a2-operational-foundation`  
**Status:** COMPLETE — SIGNED OFF

---

## Executive Summary

Milestone A2 transformed the A1 vertical slice into a **usable local development environment**. Developers can bootstrap, start the full stack with one command, submit tasks via CLI, inspect runs, tail structured logs, and validate end-to-end with automated tests — without global pnpm, corepack, or Docker (WSL Redis on Windows).

---

## What A2 Delivered

### A2.1 — Dev Environment
- Project-local pnpm via `scripts/resolve-pnpm.mjs` and `scripts/bootstrap.mjs`
- WSL Redis support; default `redis://127.0.0.1:6379`
- `scripts/diagnose-startup.mjs` for preflight/ready checks
- Config-loader fixes (`.ts` imports, startup resolution)

### A2.2 — Structured Logging
- `@acp/observability` enhanced (JSON/pretty, timestamps, child context)
- Wired into control-plane and worker
- `ACP_LOG_FORMAT=pretty|json`

### A2.3 — Dev Stack Scripts
- `dev.mjs`, `dev-down.mjs`, `logs.mjs`, `dev-session.mjs`
- Log capture under `logs/dev-<timestamp>/`
- Graceful Ctrl+C shutdown

### A2.4 — Task CLI
- `dev-cli.mjs`: submit, status, events, follow
- Auto-detects control-plane URL from active session

### A2.5 — E2E Test
- `tests/e2e/dev-stack.e2e.ts`
- `pnpm test:e2e` on isolated port 3099

### A2.6 — Documentation & Hardening
- `README.md`, `SETUP.md`, `DEVELOPMENT.md`, `ENVIRONMENT.md`
- `A2_CHECKLIST.md`, `HUMAN_ACTIONS.md`
- `resolveStartupConfiguration()` at app startup
- `.env.example` with `ACP_CONFIG_PATH`, `ACP_E2E_HTTP_PORT`

---

## Validation Record

| Check | Result |
|-------|--------|
| `pnpm typecheck` | Pass (18 packages) |
| `pnpm test` | Pass (8 passed, 1 skipped) |
| `pnpm test:e2e` | Pass (~5s, Redis required) |
| `dev.mjs` + health | Pass |
| `dev-cli` task lifecycle | Pass |
| Agent sign-off | 2026-07-14 |

---

## Known Limitations (Deferred to A3)

- Perplexity reviewer is a **placeholder** in worker processor
- Copilot PR adapter returns **stubs**, no real GitHub API calls
- Webhook routes exist; **event processing not fully wired**
- Policy YAML validated at path only; **not fully parsed into runtime**
- Runs often end in **`escalated`** until real reviewer is connected

---

## Key Commands

```powershell
node scripts/bootstrap.mjs
node scripts/dev.mjs
node scripts/dev-cli.mjs task submit --objective "test"
node scripts/dev-down.mjs
pnpm test:e2e
```

---

## Next Milestone

**A3 — Real Integrations:** See [A3_PLANNING.md](A3_PLANNING.md) and [HUMAN_ACTIONS.md](../../HUMAN_ACTIONS.md) §4–§7.

---

**Signed off:** Agent (A2 complete) — human validation recommended via HUMAN_ACTIONS.md §6
