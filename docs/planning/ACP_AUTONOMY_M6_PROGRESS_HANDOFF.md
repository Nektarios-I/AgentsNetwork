# ACP Autonomy M6 — Progress Handoff (for external LLM)

**Date:** 2026-07-28  
**Status:** COMPLETE — Milestone 6 reliability hardening fully closed  
**Branch:** `cursor/acp-autonomy-m3-usage-budget-db64`  
**Prior handoff:** `docs/ACP_AUTONOMY_M5_PROGRESS_HANDOFF.md`  
**Planning:** `docs/ACP_AUTONOMY_AND_OPERATOR_IMPLEMENTATION_PLAN.md` §8 M6  
**Redis assumptions:** `docs/ACP_AUTONOMY_M6_REDIS_PERSISTENCE_ASSUMPTIONS.md`

---

## 1. Mission completed

M6 reliability hardening is complete across:

1. Approval/human-request expiry → escalate waiting runs (API + real-stack E2E)
2. Cancel matrix: `running`, `waiting_for_external_event`, `awaiting_approval`, `awaiting_human`
3. Resume guards: still-waiting, missing task snapshot, after invalidate
4. Evidence-hash invalidate emits `approval_invalidated` and blocks progress
5. Control-plane restart durability for pending approval decide + human respond
6. Worker requeue/crash while `awaiting_*` does not auto-progress
7. Legacy projection migration: missing `risk_tier` → `medium` on read; missing task snapshot readable + resume blocked
8. Long-loop remediation under `maxCycles` (unit + real-stack E2E)
9. CLI `run follow` terminal contract excludes `awaiting_*` / `waiting_for_external_event`
10. Redis persistence assumptions documented

---

## 2. What changed (final M6 slice)

### Legacy migration
- `packages/persistence/src/legacy-projection.ts`
  - `resolve_legacy_risk_tier`, `normalize_legacy_projection`, `summarize_projection`
- `packages/persistence/src/run-projection-store.ts`
  - applies normalization on `findByRunId` / `listRecent`
- `apps/control-plane/src/routes/runs.route.ts`
  - `GET /runs/:id` defaults missing `risk_tier` to `medium`

### Invalidate hardening
- `apps/control-plane/src/routes/approvals.route.ts`
  - evidence-hash mismatch no longer falls back to the approval’s own hash
  - emits `approval_invalidated` event on invalidate

### Waiting deadlines (opt-in)
- `apps/worker/src/processors/run-task.processor.ts`
  - `ACP_APPROVAL_EXPIRES_MS` / `ACP_HUMAN_REQUEST_DEADLINE_MS` (fallback `ACP_HUMAN_WAIT_MS`)

### CLI terminal contract
- `scripts/dev-cli-terminal.mjs` shared `TERMINAL_STATES` / `isTerminalRunState`
- `scripts/dev-cli.mjs` imports the shared helper

### E2E harness
- `scripts/e2e-stack.mjs` stub-integration defaults + `envOverrides`

### Docs
- `docs/ACP_AUTONOMY_M6_REDIS_PERSISTENCE_ASSUMPTIONS.md`

---

## 3. Test coverage map

| M6 requirement | Coverage |
|----------------|----------|
| Approval expiry + escalate | `control-plane-reliability.test.ts`, e2e |
| Human deadline expiry + escalate | same |
| Cancel while `awaiting_*` | reliability |
| Cancel while `running` / `waiting_for_external_event` | reliability |
| Resume while waiting → 409 | reliability |
| Resume without task snapshot → 409 | reliability |
| Invalidate on evidence hash change | reliability |
| CP restart + approval decide | reliability |
| CP restart + human respond | reliability |
| Worker requeue while awaiting | `autonomy-m6-worker-await.test.ts` |
| Legacy risk_tier → medium | `legacy-projection.test.ts`, store + GET run |
| Long-loop maxCycles | remediation-policy unit + e2e long-loop |
| CLI follow non-terminal awaiting_* | `dev-cli-m6-follow.test.ts` |
| Redis assumptions | documented |

---

## 4. Observed validation

| When (UTC) | Command | Result |
|------------|---------|--------|
| 2026-07-28 | focused M6 integration/unit set | **26** passed |
| 2026-07-28 | `pnpm test` | **195** passed |
| 2026-07-28 | `pnpm -r typecheck` | Pass |
| 2026-07-28 | `pnpm exec vitest run tests/e2e/autonomy-m6-expiry-and-long-loop.e2e.ts` | **3** passed |
| 2026-07-28 | `pnpm test:e2e` (`--no-file-parallelism`) | **6** passed |

---

## 5. Remaining outside M6

Autonomy roadmap milestones M0–M6 are complete at the planned scope.
Any further work is post-M6 (ops hardening, live-provider soak, broader browser UI E2E, per-stack BullMQ queue names), not open M6 checklist items.
