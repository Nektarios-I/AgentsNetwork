# ACP Autonomy M6 — Progress Handoff (for external LLM)

**Date:** 2026-07-28  
**Status:** COMPLETE — Milestone 6 reliability hardening slice; awaiting next approval  
**Branch:** `cursor/acp-autonomy-m3-usage-budget-db64`  
**Prior handoff:** `docs/ACP_AUTONOMY_M5_PROGRESS_HANDOFF.md`  
**Planning:** `docs/ACP_AUTONOMY_AND_OPERATOR_IMPLEMENTATION_PLAN.md` §8 M6

---

## 1. Mission completed in this M6 slice

Focused reliability hardening around waiting-state safety:

1. Expire pending approvals on access/decide and escalate their waiting runs
2. Expire pending human requests on access/respond and escalate their waiting runs
3. Add route-level reliability tests for expiry, cancel-while-waiting, and blocked resume-while-waiting

This does **not** yet implement the full long-loop or migration matrix; it lands a small reviewable M6 slice.

---

## 2. What changed

### Control-plane expiry handling
- `apps/control-plane/src/routes/wait-expiry.ts`
  - added `expire_approval_if_needed(...)`
  - added `expire_human_request_if_needed(...)`
  - both update durable records and escalate waiting runs with `run_escalated` events

### Approval routes
- `apps/control-plane/src/routes/approvals.route.ts`
  - sweeps approval expiry on list/get/decide
  - expired approvals are no longer treated as open/pending

### Human request routes
- `apps/control-plane/src/routes/human-requests.route.ts`
  - sweeps human-request expiry on list/get/respond and in `/attention`
  - expired requests are excluded from open attention views

### Reliability tests
- `tests/integration/control-plane-reliability.test.ts`
  - approval expiry escalates run
  - human-request deadline expiry escalates run
  - survives control-plane restart between pending approval and decide
  - cancel while awaiting_human succeeds
  - cancel while awaiting_approval succeeds
  - resume while still waiting returns `409`
  - blocked resume when task snapshot is missing returns `409`
- `packages/persistence/src/__tests__/run-projection-store.test.ts`
  - task snapshots persist for restart durability
  - legacy projections without task snapshots remain readable
- `packages/orchestrator/src/__tests__/remediation-policy.test.ts`
  - long-loop remediation escalates exactly at the max cycle boundary

---

## 3. Observed validation

| When (UTC) | Command | Result |
|------------|---------|--------|
| 2026-07-28 | `vitest run tests/integration/control-plane-reliability.test.ts` | **4** passed |
| 2026-07-28 | `vitest run tests/integration/control-plane-reliability.test.ts` | **7** passed |
| 2026-07-28 | `vitest run packages/persistence/src/__tests__/run-projection-store.test.ts packages/orchestrator/src/__tests__/remediation-policy.test.ts` | **8** passed |
| 2026-07-28 | `vitest run --exclude 'tests/e2e/**'` | **174** passed |
| 2026-07-28 | `vitest run --exclude 'tests/e2e/**'` | **177** passed |
| 2026-07-28 | `vitest run --exclude 'tests/e2e/**'` | **179** passed |
| 2026-07-28 | `pnpm -r typecheck` | Pass |
| — | `pnpm test:e2e` | Not run (recommended) |

---

## 4. Remaining recommended M6 work

- Real-stack E2E for approval expiry / human-request expiry paths
- Long-loop remediation coverage under max cycle boundaries
- Explicit legacy projection migration test for missing task snapshots
- Wider restart matrix across control-plane / worker / Redis restarts

