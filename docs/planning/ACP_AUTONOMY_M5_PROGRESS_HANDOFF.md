# ACP Autonomy M5 — Progress Handoff (for external LLM)

**Date:** 2026-07-28  
**Status:** COMPLETE — Milestone 5 initial UI vertical slices over CLI/API truth; awaiting M6 approval  
**Branch:** `cursor/acp-autonomy-m3-usage-budget-db64`  
**Prior handoff:** `docs/ACP_AUTONOMY_M4_PROGRESS_HANDOFF.md`  
**Planning:** `docs/ACP_AUTONOMY_AND_OPERATOR_IMPLEMENTATION_PLAN.md` §8 M5

---

## 1. M5 target

UI feature slices after stabilized CLI/API:

1. Runs list enrichment (state + autonomy context)
2. Usage views only when backend data exists
3. Route/UI parity tests

---

## 2. M5 changes

### UI routes
- `apps/acp-ui/src/routes/tasks-runs.ts`
  - Added `GET /api/runs/:runId/usage` CLI bridge (`run usage <runId>`)
  - Preserves CLI/API source-of-truth pattern

### UI page
- `apps/acp-ui/public/runs.html`
  - Enriched server-runs table with:
    - `risk_tier`
    - `phase`
    - `actor`
    - `cycle`
    - `waiting` (kind + reason when present)

### UI tests
- `apps/acp-ui/tests/api-routes.test.ts`
  - run list parse now asserts enriched autonomy fields
  - added run usage bridge test for `/api/runs/:runId/usage`

---

## 3. Observed validation

| When (UTC) | Command | Result |
|------------|---------|--------|
| 2026-07-28 | `vitest run apps/acp-ui/tests/api-routes.test.ts` | **18** passed |
| 2026-07-28 | `vitest run apps/acp-ui/tests` | **32** passed |
| 2026-07-28 | `vitest run --exclude 'tests/e2e/**'` | **170** passed |
| 2026-07-28 | `pnpm -r typecheck` | Pass |
| — | `pnpm test:e2e` | Not run (recommended) |

---

## 4. Out of scope / next

- **M6:** reliability hardening (restart/resume matrix, long-loop E2E, timeout/expiry behavior)
- Optional UI polish:
  - run detail usage panel refinement using `/api/runs/:runId/usage`
  - quick usage drill-down links from runs/attention

