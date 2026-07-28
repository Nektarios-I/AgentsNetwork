# ACP Autonomy M3 — Progress Handoff (for external LLM)

**Date:** 2026-07-28  
**Status:** COMPLETE — Milestone 3 usage ledger + budget guardrails; awaiting M4 approval  
**Branch:** `cursor/acp-autonomy-m3-usage-budget-db64`  
**Prior handoffs:**
- `docs/ACP_AUTONOMY_M1_PROGRESS_HANDOFF.md`
- `docs/ACP_AUTONOMY_M2_PROGRESS_HANDOFF.md`
**Planning:** `docs/ACP_AUTONOMY_AND_OPERATOR_IMPLEMENTATION_PLAN.md` §8 M3  
**Also read:** `AGENTS.md`, Phase 0 docs under `docs/ACP_AUTONOMY_AND_OPERATOR_*.md`

---

## 1. Mission completed in M3

Provider-neutral usage/cost controls that stay honest about missing data:

1. `UsageRecord` with `source: provider_reported | locally_estimated | unavailable`
2. Opt-in recording from reviewer/adapters (adapters do not break when usage absent)
3. Budget policy at policy/task (tighten-only overrides) / approval `budget_cap`; warn then hard-stop → `await_human`
4. Guardrails: duplicate task submit fingerprint, repeated reviewer calls, oversized context
5. CLI/API/UI display only real or clearly labeled estimates — never invent tokens

Do **not** start M4+ unless a human explicitly approves.

---

## 2. Checklist

| Step | Deliverable | Status |
|------|-------------|--------|
| M3.1 | Contracts: UsageRecord, BudgetPolicy, events, helpers | DONE |
| M3.2 | Persistence UsageStore + run usage/budget projection fields | DONE |
| M3.3 | Orchestrator budget evaluation + fingerprint + gates | DONE |
| M3.4 | Reviewer/adapter optional usage capture (`ReviewOutcome`) | DONE |
| M3.5 | Control-plane + CLI usage routes | DONE |
| M3.6 | UI usage/budget view (honest unavailable) | DONE |
| M3.7 | Tests + finalize this handoff | DONE |

---

## 3. What changed

### Contracts
- `packages/contracts/src/usage.schema.ts` — UsageRecord, UsageAggregate, BudgetPolicy, BudgetStatus, ProviderUsageSnippet
- `packages/contracts/src/usage-helpers.ts` — aggregate/build/count/snippet_from_provider_payload
- Events: `usage_recorded`, `budget_warning`, `budget_exhausted`, `duplicate_submit_detected`
- Policy `budget` section on `PolicyConfigSchema`

### Orchestrator / config
- `budget-policy.ts` — resolve/evaluate/apply budget; task fingerprint; context measure
- Policy YAML `budget:` on default/local-dev/strict (default/local disabled; strict enabled with caps)
- YAML float parsing for `warn_ratio`

### Persistence
- `UsageStore` — records by run, aggregate, submit-fingerprint claim
- `RunProjection.usage_summary` / `budget_status`

### Reviewer / adapter-sdk
- `ReviewOutcome { decision, usage? }`; stub returns `unavailable` (or labeled `locally_estimated` only from `task.metadata.simulated_usage`)
- Live Perplexity captures `response.usage` when present; otherwise `unavailable`
- Optional `AdapterSubmissionResult.usage`

### Worker
- Pre-reviewer budget gate; records reviewer (+ optional adapter) usage
- Exhaustion → `await_human` + human request; emits budget/usage events
- Duplicate submit fingerprint → await_human

### API / CLI / UI
- `GET /runs/:id` includes `usage_summary`, `budget_status`
- `GET /runs/:id/usage` returns records + aggregate + honesty note
- CLI: `run usage <runId>`
- Run detail shows usage/budget without inventing numbers

---

## 4. Observed validation

| When (UTC) | Command | Result |
|------------|---------|--------|
| 2026-07-28 | `vitest run --exclude 'tests/e2e/**'` | **164** passed |
| 2026-07-28 | `vitest run apps/acp-ui/tests` | **31** passed |
| 2026-07-28 | `pnpm -r typecheck` (control-plane + worker + packages) | Pass |
| — | `pnpm test:e2e` | Not run (recommended) |

---

## 5. Out of scope / next

- **M4:** Operator CLI completion (parity, `--json`, policy inspect, usage report polish)
- Real-stack E2E for budget hard-stop and duplicate-submit paths still recommended
- Provider cost fields only when the provider reports them

---

## 6. How an external LLM should continue

1. Read this file + M1/M2 handoffs + Phase 0 plan.
2. If polishing M3: add E2E for budget exhaustion → `await_human` and duplicate fingerprint.
3. If product continues: wait for explicit **M4 approval**, then CLI completion per plan §8.
4. Do not invent token/cost numbers.

---

## 7. Change log

| Timestamp (UTC) | Change |
|-----------------|--------|
| 2026-07-28 | M3 started after human “Continue with M3” |
| 2026-07-28 | M3 implemented and validated (164 unit/integration tests) |
