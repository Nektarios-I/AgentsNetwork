# ACP Autonomy and Operator — Test Strategy

**Status:** Phase 0 complete (planning only; no production code changes)  
**Date:** 2026-07-25  
**Companion docs:**
- [ACP_AUTONOMY_AND_OPERATOR_GAP_AUDIT.md](./ACP_AUTONOMY_AND_OPERATOR_GAP_AUDIT.md)
- [ACP_AUTONOMY_AND_OPERATOR_IMPLEMENTATION_PLAN.md](./ACP_AUTONOMY_AND_OPERATOR_IMPLEMENTATION_PLAN.md)

---

## 1. Purpose

Define how autonomy/operator milestones will be validated so that:

- contracts remain provider-neutral and schema-enforced;
- policy and state transitions are testable and reviewable;
- human approval/question flows survive restart;
- CLI/API remain the source of truth for UI;
- cost/usage features never invent numbers;
- each milestone has a clear stop gate with observed (not claimed) test results.

---

## 2. Existing test landscape (baseline)

| Layer | Location | Relevance |
|-------|----------|-----------|
| Package unit | `packages/*/src/__tests__` | Orchestrator, remediation policy, review gate, persistence |
| Integration | `tests/integration/*` | A3–A22 flows: remediation, async adapters, logs, webhooks, checks |
| E2E | `tests/e2e/dev-stack.e2e.ts` | Real stack smoke: submit, poll, remediate-once, webhook record |
| UI unit/route | `apps/acp-ui/tests/*` | CLI bridge, stack, tasks/runs, policies, human-actions docs |
| Contract docs | `testing/contract/`, `testing/README.md` | Organizational guidance |

Known gaps today:
- no approval / human-request / risk-tier suites;
- no restart+human-resume suites;
- no usage/budget suites;
- no browser UI E2E;
- no cancel/resume operator suites.

Autonomy work must **extend** these layers, not replace them. Existing remediation and webhook tests must remain green.

---

## 3. Testing principles

1. **Contracts first** — schema tests fail before behavior is implemented.
2. **Policy is executable** — every new gate has a positive and negative test.
3. **Durability is proven** — restart tests for anything a human must resume.
4. **CLI/API truth** — UI tests assert against the same payloads the CLI returns.
5. **No fake usage** — if provider usage is unavailable, tests assert `unavailable`, not invented tokens.
6. **Secret safety** — attempts to store raw secrets in approvals/human requests must fail.
7. **Small batches** — each M1 sub-increment lands with focused tests before the next.
8. **Observed results only** — handoffs list commands run and outcomes; never imply unrun suites passed.

---

## 4. Test layers and ownership

| Layer | Owns | Typical commands |
|-------|------|------------------|
| Unit | Pure functions, schema parse, transition tables, stores with fake Redis | `pnpm test` / package vitest |
| Contract/schema | Fixture round-trips for new Zod schemas | package tests under `packages/contracts` |
| Policy/orchestrator | Risk matrix, approval gate, next-action mapping | `packages/orchestrator`, `packages/policy-engine` |
| Persistence/restart | Redis projection + approval/human stores | `packages/persistence`, integration with Redis |
| Worker/reviewer loop | Remediation + new await_* emission | `tests/integration`, worker processor tests |
| Human approval/question | API decide/respond, invalidation, expiry | control-plane route tests + integration |
| Budget/usage (M3+) | Ledger honesty, hard-stop, opt-in | adapter/reviewer + orchestrator |
| CLI | `scripts/dev-cli.mjs` behaviors, exit codes, `--json` | integration or script tests |
| UI | Route bridge + form payloads | `pnpm -F acp-ui test` |
| Real-stack E2E | Full path with Redis + CP + worker | `pnpm test:e2e` (port 3099) |
| Failure/timeout/cancel | Expiry, duplicate decide, invalid resume | integration |

---

## 5. Milestone 1 test plan (required before execute)

### 5.1 Contract / schema tests

Add under `packages/contracts` (or adjacent unit tests):

| Case | Expect |
|------|--------|
| `risk_tier` enum accepts only `low\|medium\|high\|critical` | parse ok / reject others |
| `Task` without `risk_tier` | defaulting policy documented; parser behavior explicit |
| `ApprovalRecord` requires proposal, risk_tier, timestamps, status | reject incomplete |
| `approve_with_constraints` requires structured `constraints` | reject empty constraints for that decision |
| `HumanRequest` kinds `clarification` / `manual_action` | ok |
| HumanRequest response rejecting secret-like fields | schema or API-layer reject (document which layer) |
| New run states in `RunStateSchema` | `awaiting_approval`, `awaiting_human` accepted |
| New event types round-trip | parse ok |

### 5.2 Policy / orchestrator tests

| Case | Expect |
|------|--------|
| low/medium + approving review + gates pass | `complete` (or `approved`→complete per policy) |
| high/critical + approving review | `await_approval`, not auto-complete |
| `request_changes` under maxCycles | `remediate` unchanged |
| `request_changes` at maxCycles | `escalate` or `await_human` per policy (document choice; default escalate if no structured packet) |
| reviewer `escalate` with structured human question | `await_human` + HumanRequest created |
| `autoApproveMaxSeverity` / confidence thresholds once wired | block auto-complete when exceeded |
| task risk below org floor without override | rejected at submit or forced upward |
| constraints applied on resume | worker/orchestrator sees constrained scope / one-iteration flag |

### 5.3 Persistence / restart tests

| Case | Expect |
|------|--------|
| save ApprovalRecord + reload | identical fields |
| save HumanRequest + reload | identical fields |
| RunProjection includes task snapshot | `GET` after simulated memory flush still has task |
| CP restart simulation: pending approval | still listable; decide still works |
| evidence/proposal hash change | pending approval marked `invalidated`; decide rejected |
| expiry | status `expired`; run may move to `escalated` |

### 5.4 API tests (control-plane)

| Case | Expect |
|------|--------|
| POST `/tasks` with `risk_tier` | stored on task + projection |
| GET `/runs/:id` waiting packet | includes `waiting.kind` + ref |
| POST `/approvals/:id/decide` approve | run resumable / completed per policy |
| decide `approve_with_constraints` | constraints persisted; audit_history entry |
| decide twice | second call non-zero / 409 |
| POST human-request respond answer | run resumes |
| respond with raw secret field | 400 |
| POST `/runs/:id/cancel` while waiting | `cancelled` |
| POST `/runs/:id/resume` while still waiting | 409 / clear error |
| resume after invalidate | rejected until new approval |

### 5.5 CLI tests

| Case | Expect |
|------|--------|
| `task submit --risk-tier high` | JSON/status shows high |
| `run approvals list\|decide` | matches API |
| `run questions respond` | matches API |
| `run status --json` waiting fields | present when awaiting_* |
| `run follow` on awaiting_approval | does not treat as terminal |
| invalid decide | non-zero exit |

### 5.6 UI tests (after CLI stable)

| Case | Expect |
|------|--------|
| Attention Required lists open approvals/requests | from CLI/API bridge |
| approve_with_constraints form posts structured constraints | no UI-only fields |
| question respond form | success path |
| manual_action completion without secret textarea | enforced |
| run list waiting indicator | reflects `awaiting_*` |
| task create risk select | cannot silently bypass floor (server rejects; UI shows error) |

### 5.7 Integration / E2E (M1 gate)

Reuse stub reviewer / remediate-once patterns from `tests/e2e/dev-stack.e2e.ts` and `tests/integration/a4-remediation.test.ts`.

**E2E path A — approval:**
1. submit task with high risk (stub adapter/reviewer approve)
2. observe `awaiting_approval` + ApprovalRecord
3. decide approve via API or CLI
4. run reaches `completed` (or policy terminal)
5. optional: restart CP between steps 2 and 3

**E2E path B — human clarification:**
1. drive reviewer/orchestrator to emit structured question
2. observe `awaiting_human`
3. respond via CLI
4. run resumes and completes or continues remediation

**Regression:** existing remediate-once E2E and A19–A21 webhook tests still pass.

### 5.8 Failure / timeout / cancel matrix (M1 minimum)

| Failure | Expect |
|---------|--------|
| approval expiry | `expired` + run `escalated` or policy path |
| human request defer | remains waiting; Attention still shows |
| reject approval | `cancelled` or `escalated` per decision mapping (document; prefer cancel on explicit reject) |
| duplicate webhook during wait | dedup unchanged; no double approval create |
| worker crash while awaiting_* | no auto-progress without human decide/respond |

---

## 6. Later milestone test additions

### M2 — Collaboration loop

- cycle number increments with reason recorded
- structured finding classes normalize from reviewer output
- identical blocking issues across N cycles → non-progress → `await_human` or escalate
- compact context: second review request omits unchanged bulky blobs (assert prompt/builder inputs)
- local deterministic failure avoids reviewer call when hook exists
- run status packet fields asserted in CLI `--json`

### M3 — Usage / budget

- provider_reported path when fixture includes usage
- unavailable path does not break adapters
- locally_estimated clearly labeled
- budget warn threshold emits event; hard threshold stops/awaits human
- no test fixtures with real API keys
- UI shows unavailable honestly (no fake charts)

### M4 — CLI completion

- every new operator command has `--help`, `--json`, and failure exit-code tests
- policy inspect output stable

### M5 — UI slices

- route tests per screen
- optional browser E2E if harness added; until then route+CLI parity tests are mandatory

### M6 — Reliability

- full restart matrix: CP, worker, Redis persistence assumptions documented
- migration of legacy projections without task snapshot
- long-loop stub (many remediation cycles) under maxCycles
- cancel during running / waiting_for_external_event / awaiting_*

---

## 7. Suggested new test file map (M1)

Exact names may adjust during implementation; ownership should stay clear:

| File | Focus |
|------|-------|
| `packages/contracts/src/__tests__/risk.schema.test.ts` | risk_tier |
| `packages/contracts/src/__tests__/approval.schema.test.ts` | ApprovalRecord |
| `packages/contracts/src/__tests__/human-request.schema.test.ts` | HumanRequest |
| `packages/orchestrator/src/__tests__/risk-policy.test.ts` | autonomy matrix |
| `packages/orchestrator/src/__tests__/approval-gate.test.ts` | await_approval decisions |
| `packages/persistence/src/__tests__/approval-store.test.ts` | Redis store |
| `packages/persistence/src/__tests__/human-request-store.test.ts` | Redis store |
| `packages/persistence/src/__tests__/run-projection-task-snapshot.test.ts` | task durability |
| `tests/integration/autonomy-m1-approvals.test.ts` | API + orchestrator path |
| `tests/integration/autonomy-m1-human-requests.test.ts` | clarification/manual |
| `tests/integration/autonomy-m1-restart-resume.test.ts` | restart |
| `tests/e2e/autonomy-m1-attention.e2e.ts` | real stack paths A/B |
| `apps/acp-ui/tests/attention.test.ts` | Attention / decide / respond routes |

Keep extending existing files when a small assertion belongs next to an existing suite (e.g. lifecycle transition table tests).

---

## 8. Validation commands (per milestone gate)

Minimum observed commands before claiming M1 done:

```bash
# unit / integration (repo standard)
node scripts/resolve-pnpm.mjs test

# focused packages if scripts support filters — otherwise full suite above
# pnpm -F @acp/contracts test
# pnpm -F @acp/orchestrator test
# pnpm -F @acp/persistence test

# UI
pnpm -F acp-ui test

# real stack E2E (Redis required)
node scripts/resolve-pnpm.mjs run test:e2e
```

Manual smoke (document run ids in handoff):

```bash
node scripts/dev.mjs
node scripts/dev-cli.mjs task submit --objective "m1 approval smoke" --risk-tier high --policy default-review-policy
node scripts/dev-cli.mjs run status <runId> --json
node scripts/dev-cli.mjs run approvals list <runId>
# decide / respond as applicable
node scripts/dev-down.mjs
```

UI smoke: Attention Required shows same approval id as CLI.

---

## 9. Definition of done (testing)

A milestone is not done until:

1. New tests for that milestone’s behaviors are committed and observed green.
2. Baseline suites (remediation, webhooks, UI routes, E2E smoke) are observed green or failures are explained with fixes.
3. Handoff lists **commands run**, **results**, and **remaining recommended tests**.
4. No production path depends on UI-only state.
5. Secret-safety negative tests exist for any human-input surface added.

---

## 10. Risks in testing strategy

| Risk | Mitigation |
|------|------------|
| Flaky live provider tests | Prefer stub reviewer/adapters for autonomy gates; live tests optional and human-gated |
| E2E port conflicts (3099) | Keep isolated E2E env; document Redis requirement |
| Over-large first PR | Enforce M1 sub-increments with tests per step |
| Dual sources of policy truth | Tests load mapped `PolicyConfig` only; mark unloaded YAML docs-only |
| UI tested with fixtures only | Require bridge tests that invoke CLI/API shapes |

---

## 11. Phase 0 stop

This document is planning only. No new test files are added until Milestone 1 implementation is approved.
