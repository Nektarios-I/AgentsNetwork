# UI-4 — Remaining system surface

**Status:** Complete (July 2026)

## Delivered

| Feature | Implementation |
|---------|----------------|
| Detached single-app start | `scripts/ui-run-app-detached.mjs` + Stack buttons |
| Policy YAML viewer | `/policies.html` + `/api/policies` |
| HUMAN_ACTIONS guide | `/guide.html` + `/api/human-actions` |
| Integration status | Tools screen + `/api/integrations/status` |
| Run integration modes | Run Detail card from run metadata |

## Full coverage status

Script/CLI workflows: **~100%** (equivalents for blocking commands).

| Still CLI-only | Reason |
|----------------|--------|
| `dev.mjs` blocking | Use detached start; intentional |
| `logs.mjs --follow` | Auto-refresh poll equivalent |
| `dev-cli run follow` | Status poll equivalent |
| Secret values | Never exposed in UI |

## Screens (7)

Stack | New Task | Runs | Logs | Tools | Policies | Guide

---

**Last updated:** July 2026
