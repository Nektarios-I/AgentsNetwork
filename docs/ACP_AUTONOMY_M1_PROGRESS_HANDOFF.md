# ACP Autonomy M1 — Progress Handoff (for external LLM)

**Date:** 2026-07-25  
**Status:** COMPLETE — Milestone 1 implemented; M2 continued on `cursor/acp-autonomy-m2-collaboration-db64`  
**Branch:** `cursor/acp-autonomy-m1-approvals-db64` (superseded for ongoing work by M2 branch)  
**Next handoff:** `docs/ACP_AUTONOMY_M2_PROGRESS_HANDOFF.md`  
**Base docs (read first):**
1. `docs/ACP_AUTONOMY_AND_OPERATOR_GAP_AUDIT.md`
2. `docs/ACP_AUTONOMY_AND_OPERATOR_IMPLEMENTATION_PLAN.md`
3. `docs/ACP_AUTONOMY_AND_OPERATOR_TEST_STRATEGY.md`
4. `AGENTS.md`
5. `PROJECT_HANDOFF_A21.md`
6. This file

---

## 1. Mission completed in M1

Implemented **Milestone 1 only**:

> Risk tiers + first-class approval records + human clarification/manual-action state machine.

Do **not** start M2+ (collaboration compaction, usage ledger, etc.) unless a human explicitly approves.

---

## 2. Locked design defaults (used)

1. Non-terminal states: `awaiting_approval`, `awaiting_human`. `escalated` remains terminal.
2. Separate entities: `ApprovalRecord` vs `HumanRequest`.
3. `risk_tier`: `low | medium | high | critical` — distinct from review `severity`.
4. Task cannot weaken policy `floor_tier` without `risk_override_approval_id`.
5. Full `Task` snapshot persisted on `RunProjection.task`.
6. Secrets: `secret_ref` / attestation only (schema rejects secret field names).
7. Missing/omitted `risk_tier` resolved to policy default (`medium` via risk policy).
8. UI: Attention page + run-detail waiting indicators + task risk select (no usage screens).

---

## 3. What changed (by area)

### Contracts (`packages/contracts`)
- New: `risk.schema.ts`, `approval.schema.ts`, `human-request.schema.ts`
- Extended: `task.schema.ts` (`risk_tier`, `risk_override_approval_id`)
- Extended: `run.schema.ts` (`awaiting_approval`, `awaiting_human`, `waiting`, `phase`, `actor`, `cycle`, `risk_tier`)
- Extended: `event.schema.ts` (approval/human/resume/cancel events)
- Extended: `policy.schema.ts` (`risk` section)

### Orchestrator / policy
- New: `risk-policy.ts`, `autonomy-resolver.ts`, `approval-factory.ts`
- `resolveNextAction`: escalate/reject default to `await_human`
- `orchestrateRun`: applies remediation caps + risk autonomy (`await_approval` for high/critical / threshold failures)
- Wired `autoApproveMaxSeverity` + confidence minimum into auto-complete gating
- Policy YAML: `default-review-policy`, `strict-review-policy`, `local-dev-policy` include `risk` blocks
- Config loader maps `risk` via `RiskPolicySchema`

### Persistence
- New: `ApprovalStore`, `HumanRequestStore` (Redis)
- `RunProjection` includes optional `task`, `last_review_verdict`, extended `nextAction`
- Run summaries expose risk/phase/actor/cycle/waiting

### Control-plane API
- `POST /tasks` validates risk floor; stores task snapshot; returns `risk_tier`
- `GET /runs/:id` returns waiting/attention packet + task
- `POST /runs/:id/cancel`, `POST /runs/:id/resume`
- Approvals: list/get/decide (+ open list)
- Human requests: list/get/respond
- `GET /attention` aggregates open approvals + human requests
- Dependency: `@acp/orchestrator` added to control-plane

### Worker
- Creates `ApprovalRecord` / `HumanRequest` on `await_*`
- Skips execution while `awaiting_approval` / `awaiting_human`
- Persists `task`, `evidence_hash`, waiting refs, phase/actor/cycle

### CLI (`scripts/dev-cli.mjs`)
- `task submit --risk-tier`
- `run approvals list|get|decide`
- `run questions list|get|respond`
- `run cancel`, `run resume`
- `attention list`
- Terminal set unchanged (`awaiting_*` are non-terminal for follow)

### UI (`apps/acp-ui`)
- `/attention.html` inbox with decide/respond forms
- Task create risk tier select
- Run detail shows risk/phase/actor/cycle/waiting
- API bridge routes in `src/routes/attention.ts`
- Nav link: Attention

### Docs
- Phase 0 trio under `docs/ACP_AUTONOMY_AND_OPERATOR_*.md`
- This handoff
- `HUMAN_ACTIONS.md` §11 operator commands

---

## 4. M1 checklist status

| Step | Deliverable | Status |
|------|-------------|--------|
| M1.1 | Contracts | DONE |
| M1.2 | Orchestrator/policy gates | DONE |
| M1.3 | Redis stores + task snapshot | DONE |
| M1.4 | Control-plane routes | DONE |
| M1.5 | Worker await_* | DONE |
| M1.6 | CLI | DONE |
| M1.7 | Focused tests | DONE (see §6) |
| M1.8 | UI Attention | DONE |
| M1.9 | Handoff + HUMAN_ACTIONS | DONE |

---

## 5. Operator cheat sheet

```bash
# high-risk submit (will pause for approval after successful review)
node scripts/dev-cli.mjs task submit --objective "..." --risk-tier high

node scripts/dev-cli.mjs run status <runId>
node scripts/dev-cli.mjs run approvals list <runId>
node scripts/dev-cli.mjs run approvals decide <approvalId> --decision approve
# or:
node scripts/dev-cli.mjs run approvals decide <approvalId> --decision approve_with_constraints --one-iteration-only

node scripts/dev-cli.mjs run questions list <runId>
node scripts/dev-cli.mjs run questions respond <requestId> --action answer --answer-text "..."
node scripts/dev-cli.mjs attention list
```

UI: `http://127.0.0.1:3080/attention.html`

---

## 6. Observed validation log

| When (UTC) | Command | Result |
|------------|---------|--------|
| 2026-07-25 | `pnpm -r typecheck` | Pass after control-plane orchestrator dep + webhook nextAction widen |
| 2026-07-25 | `vitest run --exclude 'tests/e2e/**'` | Pass: **144** tests / 40 files |
| 2026-07-25 | `vitest run apps/acp-ui/tests` | Pass: **31** tests / 7 files (includes attention bridge tests) |
| 2026-07-25 | `pnpm -r typecheck` | Pass |
| — | `pnpm test:e2e` | Not run in this session (Redis/real stack). **Recommended before merge.** |

Note: root `package.json` test script exclude glob is now quoted (`'tests/e2e/**'`) so vitest actually discovers tests.

---

## 7. Known gaps / follow-ups (do not silently expand)

1. **E2E real-stack paths** for await_approval → decide → completed and await_human → respond → resume not added yet (recommended before calling M1 “production ready”).
2. **Evidence hash invalidation** uses projection metadata `evidence_hash` / bundle id; full bundle re-hash on decide is limited when bundle is not reloaded.
3. **`approved` → `completed`** for human approve is collapsed in control-plane decide handler (approved then immediately completed). Lifecycle allows both; acceptable for M1.
4. **`review-task` queue** still a stub; review remains inline in `run-task`.
5. **M2+** not started: finding taxonomy, non-progress detection, context compaction, usage ledger.

---

## 8. How an external LLM should continue

1. Read this handoff + Phase 0 docs.
2. Confirm branch `cursor/acp-autonomy-m1-approvals-db64` and PR state.
3. If asked for M1 polish: run Redis E2E smoke for approval/human paths; fix any regressions only.
4. If asked for next product work: wait for explicit **M2 approval**, then follow implementation plan §8 (collaboration loop hardening).
5. Never claim E2E passed unless you run it and append results to §6.

---

## 9. Change log (append-only)

| Timestamp (UTC) | Change |
|-----------------|--------|
| 2026-07-25 | Phase 0 docs approved; M1 kicked off; handoff created |
| 2026-07-25 | M1 contracts/orchestrator/persistence/API/worker/CLI/UI/tests landed; handoff marked COMPLETE pending human M2 approval |
