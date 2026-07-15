# UI Milestone — Validation Record

**Date:** July 2026  
**Scope:** UI-1 through UI-4

## Automated

| Check | Result |
|-------|--------|
| `pnpm -F acp-ui typecheck` | Pass |
| `pnpm -F acp-ui test` | 28/28 pass |

## API smoke (server restarted with latest code)

| Endpoint | Result |
|----------|--------|
| `GET /api/policies` | 200 |
| `GET /api/human-actions` | 200 |
| `GET /api/integrations/status` | 200 |
| `GET /api/stack/status` | 200 |
| `GET /api/env/check` | 200 |
| `GET /api/runs/server` | 503 when stack down; 200 when stack up |

## End-to-end (July 2026)

| Step | Result |
|------|--------|
| Start Redis via UI | Pass |
| Start stack via UI | Pass |
| Server runs list | Pass |
| Task submit + terminal poll | Pass |
| Stop stack via UI | Pass |

## Manual checklist (operator)

```powershell
pnpm -F acp-ui dev
# Stack → Start Redis → Dev up → Start stack
# New Task → submit → Run Detail → terminal state
# Runs → Server runs tab
# Logs → auto-refresh
# Tools → env check, integrations
# Policies → load YAML
# Guide → human actions tables
# Stack → Stop stack
node scripts/dev-cli.mjs task submit --objective "cli fallback check"
```

## Coverage verdict

All script-based workflows covered via CLI bridge or equivalent polling.  
Secrets never exposed. Core control-plane/worker unchanged.

---

See [UI_PLANNING.md](./UI_PLANNING.md) for milestone index.
