# ACP Autonomy M2 — Progress Handoff (for external LLM)

**Date:** 2026-07-26  
**Status:** COMPLETE — Milestone 2 collaboration loop hardening; awaiting M3 approval  
**Branch:** `cursor/acp-autonomy-m2-collaboration-db64`  
**Prior handoff:** `docs/ACP_AUTONOMY_M1_PROGRESS_HANDOFF.md`  
**Planning:** `docs/ACP_AUTONOMY_AND_OPERATOR_IMPLEMENTATION_PLAN.md` §8 M2  
**Also read:** `AGENTS.md`, Phase 0 docs under `docs/ACP_AUTONOMY_AND_OPERATOR_*.md`

---

## 1. Mission completed in M2

Policy-bounded worker/reviewer collaboration hardening:

1. Explicit collaboration **cycle** + **reason**
2. Structured **findings** (`blocker | required_change | optional_improvement | question_for_human | accepted`)
3. **Non-progress** detection → `await_human` after identical blocking fingerprints
4. **Compact review context** (truncated logs/diffs + stable refs + unresolved findings)
5. **Local deterministic checks** skip expensive reviewer when logs/tests clearly fail
6. Run status packet includes cycle/reason/findings/collaboration_summary

Do **not** start M3 (usage ledger) unless a human explicitly approves.

---

## 2. Checklist

| Step | Deliverable | Status |
|------|-------------|--------|
| M2.1 | Contracts: findings, collaboration summary/cycle, policy knobs | DONE |
| M2.2 | Orchestrator: non-progress, compact context, local-check gate | DONE |
| M2.3 | Persistence + worker wiring | DONE |
| M2.4 | API/CLI status packet | DONE |
| M2.5 | Tests | DONE |
| M2.6 | UI cycle/findings display | DONE |
| M2.7 | Finalize this handoff | DONE |

---

## 3. What changed

### Contracts
- `packages/contracts/src/collaboration.schema.ts` — cycle/summary/policy
- Extended `review.schema.ts` — `ReviewFinding`, `findings[]`, `compact_context` on request
- Extended `policy.schema.ts` — `collaboration` section
- Events: `collaboration_cycle_started`, `local_checks_failed`, `non_progress_detected`

### Orchestrator
- `findings.ts`, `local-checks.ts`, `compact-context.ts`, `collaboration-loop.ts`
- `orchestrateRun(..., collaboration?)` returns findings + non_progress flags
- Remediation instructions prefer actionable findings

### Policy YAML
- `collaboration.max_identical_blocking_cycles` etc. on default/local-dev/strict

### Worker
- Local checks before reviewer (policy-gated)
- Compact context injected into review request
- Persists `collaboration_summary` on projection; emits cycle/local/non-progress events

### API / UI
- `GET /runs/:id` includes `cycle_reason`, `findings`, `collaboration_summary`
- Run detail UI shows cycle reason + findings + compact summary

---

## 4. Observed validation

| When (UTC) | Command | Result |
|------------|---------|--------|
| 2026-07-26 | `vitest run --exclude 'tests/e2e/**'` | **149** passed |
| 2026-07-26 | `vitest run apps/acp-ui/tests` | **31** passed |
| 2026-07-26 | `pnpm -r typecheck` | Pass |
| — | `pnpm test:e2e` | Not run (recommended) |

---

## 5. Out of scope / next

- **M3:** usage ledger + budgets (separate approval)
- Real-stack E2E for non-progress / local-check skip paths still recommended
- `review-task` queue remains a stub

---

## 6. How an external LLM should continue

1. Read this file + M1 handoff + Phase 0 plan.
2. If polishing M2: add E2E for local-check skip and non-progress → await_human.
3. If product continues: wait for explicit **M3 approval**, then implement usage ledger per plan §8.
4. Do not invent token/cost numbers.

---

## 7. Change log

| Timestamp (UTC) | Change |
|-----------------|--------|
| 2026-07-26 | M2 started after human continue request |
| 2026-07-26 | M2 implemented and validated (149 unit/integration tests) |
