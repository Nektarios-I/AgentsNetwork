# ACP Autonomy and Operator — Implementation Plan

**Status:** Phase 0 complete (planning only; no production code changes)  
**Date:** 2026-07-25  
**Companion docs:**
- [ACP_AUTONOMY_AND_OPERATOR_GAP_AUDIT.md](./ACP_AUTONOMY_AND_OPERATOR_GAP_AUDIT.md)
- [ACP_AUTONOMY_AND_OPERATOR_TEST_STRATEGY.md](./ACP_AUTONOMY_AND_OPERATOR_TEST_STRATEGY.md)

---

## 1. Goal

Evolve ACP from a review-gated task orchestrator into a practical, cost-aware, human-supervised system where:

- a worker/reviewer pair can iterate within policy for extended periods;
- humans are interrupted only for meaningful decisions, credentials/manual steps, high-risk approvals, non-convergence, budget/time limits, or insufficient evidence;
- CLI/API remain the source of truth; UI is an operator console over those capabilities;
- every important decision has evidence, policy evaluation, and a testable state transition.

This plan is **domain-agnostic**. Do not shape architecture around any single example application.

---

## 2. Non-negotiable constraints

1. Contracts-first; provider-neutral shared domain types.
2. Architecture remains: Human/CLI/UI → control-plane → Redis/BullMQ → worker/adapters → evidence → reviewer → orchestrator/policy → durable state.
3. No UI-only workflow semantics; no UI bypass of control-plane/CLI bridge for privileged actions.
4. Secret safety: never commit, log, expose, or store secret values in approvals, human requests, events, or UI state.
5. snake_case for new variables, functions, files, and internal identifiers unless an external API requires otherwise.
6. Prefer extending existing files/types over new abstraction layers.
7. Vertical slices per capability; stop at each milestone review gate.
8. Cost honesty: never invent token/cost numbers.
9. `UI_PLANNING.md` historical “no core changes” rule is **superseded for autonomy features** (core first, then UI).

---

## 3. Locked design defaults

These defaults are locked unless explicitly overridden at M1 approval:

1. Add non-terminal run states `awaiting_approval` and `awaiting_human`; keep `escalated` **terminal**.
2. Separate durable entities: `ApprovalRecord` vs `HumanRequest` (question | manual_action). UI “Attention Required” projects both.
3. `risk_tier`: `low | medium | high | critical` on Task (policy default) and on approval targets / action proposals. Distinct from review `severity`.
4. Task metadata cannot weaken organization/system safety floors without an explicit approved override record.
5. Persist full `Task` snapshot on `RunProjection` (durability prerequisite for resume).
6. Secret entry uses attestation / `secret_ref` only — never raw secret payloads.
7. M1 UI scope: Attention Required + run-detail actions only (no usage screens).
8. Legacy runs without `risk_tier`: treat as `medium` on read.

---

## 4. Target workflow and state model

```mermaid
stateDiagram-v2
  direction LR
  [*] --> queued
  queued --> running
  running --> waiting_for_external_event: async_adapter
  waiting_for_external_event --> running: poll_or_webhook
  running --> collecting_evidence
  collecting_evidence --> review_in_progress
  review_in_progress --> remediation_requested: request_changes
  remediation_requested --> running: cycle_plus
  review_in_progress --> awaiting_approval: high_risk_or_policy
  review_in_progress --> awaiting_human: question_or_manual
  review_in_progress --> completed: auto_ok_low_risk
  awaiting_approval --> running: approve_or_constraints
  awaiting_approval --> cancelled: reject_or_cancel
  awaiting_human --> running: answer_or_manual_done
  awaiting_human --> cancelled: reject
  remediation_requested --> awaiting_human: non_progress_or_budget
  awaiting_approval --> escalated: expired
  awaiting_human --> escalated: expired
  completed --> [*]
  failed --> [*]
  cancelled --> [*]
  escalated --> [*]
```

### 4.1 NextAction extensions

Current (`packages/orchestrator/src/next-action-resolver.ts`):
`complete | remediate | retry | escalate | cancel`

Add:
- `await_approval`
- `await_human`

Map structured human interrupts to these **before** terminal `escalate`. Use `escalate` for expiry, exhausted unstructured handoff, or policy-disabled human workflow.

### 4.2 Human decision packet (minimum fields)

- `task_id`, `run_id`, correlation ids
- `risk_tier`
- proposed action **or** question/manual instructions
- recommendation + consequences
- evidence snapshot refs
- last reviewer verdict / cycle
- options + deadline
- waiting reason
- usage/budget status when available (M3+)

---

## 5. Data model (M1 contracts)

### 5.1 `risk_tier` (`packages/contracts/src/risk.schema.ts`)

```ts
// conceptual shape — implement in M1
RiskTierSchema = z.enum(["low", "medium", "high", "critical"])
```

Add to `TaskSchema`:
- `risk_tier` (default from policy profile)
- optional `risk_override_approval_id` when tightening/weakening requires prior approval

### 5.2 `ApprovalRecord` (`packages/contracts/src/approval.schema.ts`)

Must represent:
- exact proposed action (structured `action_proposal`)
- `task_id`, `run_id`, correlation ids
- `risk_tier`
- evidence snapshot/reference + content hash for invalidation
- reviewer verdict/rationale (optional machine input)
- requested human action summary
- options: `approve | reject | approve_with_constraints | request_changes | cancel`
- human response/comment
- who/what approved (`decided_by`)
- `created_at`, `decided_at`, `expires_at`
- `status`: `pending | decided | expired | invalidated`
- `constraints` object when `approve_with_constraints`
- `audit_history[]`

Constraint examples (structured, not free prose only):
- narrower scope
- lower budget cap (field reserved; enforced in M3)
- one iteration only
- read-only mode
- specific environment only
- manual confirmation before external action

### 5.3 `HumanRequest` (`packages/contracts/src/human-request.schema.ts`)

Kinds: `clarification | manual_action`

Fields:
- `task_id`, `run_id`
- `kind`
- `question` / `instructions`
- `context_summary`
- `options[]` (for choices)
- `recommendation` (reviewer may recommend; must not silently decide)
- `consequences`
- `required_input_format`
- `deadline`
- `status`: `open | answered | deferred | rejected | expired | completed`
- response payload (non-secret)
- for manual_action: verification checklist + `completion_attestation`
- for secrets: `secret_ref` / env var name only

### 5.4 Run / event / policy extensions

**Run states:** add `awaiting_approval`, `awaiting_human` to `RunStateSchema` + `AllowedTransitions`.

**Events:** add at least:
- `approval_requested`, `approval_decided`, `approval_invalidated`
- `human_input_requested`, `human_input_received`
- `run_resumed`, `run_cancel_requested` (if not covered)

**PolicyConfig:** add risk autonomy section, e.g.:

```yaml
risk:
  default_tier: medium
  floors:
    min_tier_for_external_actions: high
  autonomy:
    low:
      auto_complete: true
      require_human_approval: false
      max_remediation_cycles: 5
    medium:
      auto_complete: true
      require_human_approval: false
      max_remediation_cycles: 3
    high:
      auto_complete: false
      require_human_approval: true
      max_remediation_cycles: 2
    critical:
      auto_complete: false
      require_human_approval: true
      max_remediation_cycles: 1
```

Wire existing unused fields where intent matches:
- `autoApproveMaxSeverity`
- `confidence.minimumForAutoApproval`

Mark `escalation-policy.yaml` / `retry-policy.yaml` as docs-only **or** fold needed knobs into `PolicyConfig` in the milestone that uses them — no dual sources of truth.

### 5.5 Persistence

Extend `RunProjection`:
- `task` snapshot (full `Task`)
- `risk_tier`
- `phase` / `actor` (string enums initially)
- `cycle` (may mirror `currentAttempt` in M1; formalize in M2)
- `waiting`: `{ kind: "approval"|"human"|null, ref_id?: string, reason?: string }`
- `last_review_verdict` (optional denorm)

New Redis stores (pattern after webhook delivery store):
- `packages/persistence/src/approval-store.ts`
- `packages/persistence/src/human-request-store.ts`

---

## 6. Milestone sequence

| ID | Milestone | Outcome | Auto-continue? |
|----|-----------|---------|----------------|
| **P0** | Audit + design docs | This plan + audit + test strategy | Stop after docs |
| **M1** | Risk tiers + approvals + human requests | Pause/resume human supervision via API/CLI + UI Attention | **Stop for approval** |
| **M2** | Collaboration loop hardening | Cycle/actor/phase visibility, structured findings, non-progress, compact context | Stop |
| **M3** | Usage ledger + budgets | Provider-neutral ledger; opt-in budgets; honest unavailable | Stop |
| **M4** | Operator CLI completion | Full parity commands + JSON + exit codes | Stop |
| **M5** | UI vertical slices | Runs/Attention/Approvals/Questions/Usage from real APIs | Stop |
| **M6** | Reliability hardening | Restart/resume, migration, E2E long-loop, cancel/timeout | Stop |

Vertical slice order inside each milestone:

1. contracts/schema  
2. policy/orchestrator  
3. persistence and API  
4. CLI  
5. targeted unit/integration tests  
6. UI support (only after CLI/API stable)  
7. UI tests  
8. documentation + handoff  
9. **stop / review gate**

---

## 7. Milestone 1 — detailed plan (first implementable)

### 7.1 Name

**Risk tiers + first-class approval records + human clarification/manual-action state machine**

### 7.2 Why first

Without M1, longer remediation loops still terminate into unstructured `escalated`, and high-risk actions can complete from machine approve alone. Remediation already exists; human-supervised autonomy does not.

### 7.3 Sub-increments (narrow)

| Step | Deliverable | Primary files |
|------|-------------|---------------|
| M1.1 | Contracts: risk, approval, human-request; run/event/policy/task extensions | `packages/contracts/src/*` |
| M1.2 | Lifecycle + next-action + risk/approval gates | `packages/orchestrator/*`, `packages/policy-engine/*`, `packages/config-loader/*`, `config/policies/*` |
| M1.3 | Redis stores + task snapshot on projection | `packages/persistence/*` |
| M1.4 | Control-plane routes: approvals, human-requests, cancel, resume; richer run GET | `apps/control-plane/src/routes/*`, `app.ts` |
| M1.5 | Worker emits await_* and persists waiting refs; resume path requeues safely | `apps/worker/src/processors/run-task.processor.ts`, remediation processor |
| M1.6 | CLI commands + status waiting packet | `scripts/dev-cli.mjs` |
| M1.7 | Focused tests (see test strategy M1 section) | `packages/*/__tests__`, `tests/integration/*` |
| M1.8 | UI Attention + run-detail forms + task risk select | `apps/acp-ui/**` |
| M1.9 | Docs: HUMAN_ACTIONS update, short operator guide, progress handoff | `HUMAN_ACTIONS.md`, `docs/*`, handoff |

### 7.4 Explicitly out of M1

- Usage ledger enforcement / budget hard-stops (schema placeholders optional but unused)
- Deep context compaction and finding taxonomy (M2)
- Moving review execution fully onto `review-task` queue (optional cleanup later)
- New adapters / multi-tenant auth
- Decorative UI with fake data

### 7.5 M1 stop / review gate

M1 is complete only when all are true:

1. A high/critical (or policy-gated) run enters `awaiting_approval` with a durable `ApprovalRecord`.
2. Human can `approve`, `reject`, `approve_with_constraints`, `request_changes`, or `cancel` via API and CLI.
3. A clarification/manual_action creates `HumanRequest` and `awaiting_human`; respond resumes deterministically.
4. Control-plane restart preserves task snapshot + pending approval/human request; resume still works.
5. Secrets cannot be stored in approval/human-request payloads (rejection tests).
6. UI Attention Required and run detail reflect the same state as CLI/API.
7. Focused unit/integration/UI route tests green; existing remediation/E2E not regressed.

---

## 8. Later milestones (summary only — separate approval)

### M2 — Collaboration loop hardening

- Explicit `cycle` + reason on projection
- Structured finding classification: `blocker | required_change | optional_improvement | question_for_human | accepted`
- Non-progress detection (repeated identical blocking issues / unchanged evidence hash)
- Compact collaboration summary + artifact refs; avoid resending huge unchanged context
- Deterministic local checks before expensive reviewer calls when architecture already supports it
- Run status packet: phase, actor, cycle, last verdict, next action, waiting reason

### M3 — Usage ledger + budgets

- Provider-neutral `UsageRecord` with `source: provider_reported | locally_estimated | unavailable`
- Optional adapter-sdk / reviewer recording hooks (non-breaking if absent)
- Budgets at policy/task/run/cycle where feasible; warn then stop/escalate
- Guardrails: duplicate submit, repeated reviewer calls, oversized context
- CLI/UI display only real or clearly labeled estimates

### M4 — Operator CLI completion

- Finish any remaining parity commands, `--json`, non-zero exits, policy inspect, usage report

### M5 — UI vertical slices

- Feature-by-feature after each core slice; runs list enrichment; usage views only when data exists

### M6 — Reliability hardening

- Restart/resume matrix, migration of legacy projections, long-loop E2E, cancel/timeout/expiry

---

## 9. Packages / files likely affected

### Contracts
- `packages/contracts/src/task.schema.ts`
- `packages/contracts/src/run.schema.ts`
- `packages/contracts/src/event.schema.ts`
- `packages/contracts/src/policy.schema.ts`
- New: `risk.schema.ts`, `approval.schema.ts`, `human-request.schema.ts`
- `packages/contracts/src/index.ts`

### Policy / orchestrator
- `packages/orchestrator/src/lifecycle.ts`
- `packages/orchestrator/src/state-machine.ts`
- `packages/orchestrator/src/next-action-resolver.ts`
- `packages/orchestrator/src/orchestrator.ts`
- `packages/orchestrator/src/review-gate.ts`
- New: `risk-policy.ts`, `approval-gate.ts`
- `packages/policy-engine/src/policy-engine.ts`
- `packages/config-loader/src/policy-config.ts`
- `config/policies/default-review-policy.yaml`
- `config/policies/strict-review-policy.yaml`
- `config/policies/local-dev-policy.yaml`

### Persistence / control-plane / worker
- `packages/persistence/src/run-projection-store.ts`
- New: `approval-store.ts`, `human-request-store.ts`
- `apps/control-plane/src/routes/tasks.route.ts`
- `apps/control-plane/src/routes/runs.route.ts`
- New routes: approvals, human-requests
- `apps/control-plane/src/app.ts`
- `apps/control-plane/src/server/dependency-container.ts`
- `apps/worker/src/processors/run-task.processor.ts`
- `apps/worker/src/processors/remediation.processor.ts`

### CLI / UI
- `scripts/dev-cli.mjs`
- `apps/acp-ui/src/routes/tasks-runs.ts` (+ new attention routes)
- `apps/acp-ui/public/run-detail.html`
- `apps/acp-ui/public/runs.html`
- `apps/acp-ui/public/task-new.html`
- `apps/acp-ui/public/app.js` / CSS as needed
- `apps/acp-ui/tests/*`

### Docs / handoff (during M1+)
- `HUMAN_ACTIONS.md`
- Operator guide under `docs/`
- New progress handoff (e.g. `PROJECT_HANDOFF_AUTONOMY_M1.md`) when M1 completes

---

## 10. CLI / API design

### Control-plane (source of truth)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/tasks` | Accept `risk_tier`; apply policy default; reject illegal weakening |
| GET | `/runs/:runId` | Include phase, actor, cycle, risk_tier, waiting, attention refs |
| GET | `/runs/:runId/approvals` | List approval records for run |
| GET | `/approvals/:approvalId` | Get one |
| POST | `/approvals/:approvalId/decide` | `{ decision, constraints?, comment? }` |
| GET | `/runs/:runId/human-requests` | List |
| GET | `/human-requests/:requestId` | Get one |
| POST | `/human-requests/:requestId/respond` | `{ action: answer\|defer\|reject\|complete_manual, ... }` |
| POST | `/runs/:runId/cancel` | Cancel |
| POST | `/runs/:runId/resume` | Resume only if waiting cleared and proposal valid |

Decide options: `approve | reject | approve_with_constraints | request_changes | cancel`.

Secret fields in respond body → `400` with clear error; accept `secret_ref` / attestation only.

### CLI (`scripts/dev-cli.mjs`)

```
task submit --risk-tier <tier> ...
run status <runId> [--json]
run approvals list|get|decide ...
run questions list|get|respond ...   # clarification + manual_action
run cancel <runId>
run resume <runId>
```

Requirements:
- Human-readable and `--json` machine-readable output
- Non-zero exit on validation/decision failures
- Do not overload one ambiguous command

### UI parity (after CLI stable)

- Runs list: state, phase/actor, risk, cycle, age, waiting indicator
- Run detail: task, findings/evidence summary, cycles, approvals, questions, logs/events, outcome
- Attention Required inbox
- Approval actions including constraints form
- Question/manual-action forms (no secret textarea)
- Task create: risk select + policy default visibility
- Tests prove UI reflects CLI/API truth

---

## 11. Policy defaults (initial recommendation)

| Tier | Auto-complete when review approves | Human approval | Default max remediation cycles |
|------|------------------------------------|----------------|--------------------------------|
| low | yes (if gates pass) | no | 5 |
| medium | yes (if gates pass) | no | 3 |
| high | no | yes | 2 |
| critical | no | yes | 1 |

Additional:
- High/critical actions never become automatic merely because the worker claims safety.
- Reviewer may recommend defaults on human questions; may not silently decide project choices.
- Local-dev policy may raise cycle caps but must not remove high/critical approval floors without explicit override machinery.

---

## 12. Migration and backward compatibility

1. **Old projections without `risk_tier`:** default `medium` on read; new submits get policy default.
2. **`escalated` remains terminal** for old clients; new waiting states are additive.
3. **`approved` state:** prefer transitioning through `approved` when a human/policy approval record exists; allow direct `completed` for low/medium auto path if policy allows.
4. **Task repository:** write task snapshot into projection on submit; `GET /tasks/:id` rehydrates from projection when memory miss.
5. **Dead YAML profiles:** document as non-operative or fold knobs — never leave conflicting live sources.
6. **CLI/UI terminal sets:** treat `awaiting_*` as non-terminal (follow/poll continues).
7. **Event consumers:** additive event types; do not rename existing ones in M1.

---

## 13. Cost-efficiency rules (preserve / implement across milestones)

- Do not call reviewer when deterministic local checks already fail and can be fixed first (M2+ where hooks exist).
- Do not resend unchanged huge context; summarize + reference artifacts by id/path (M2).
- Deduplicate identical task submissions and webhook retries (webhook dedup exists; extend patterns carefully).
- Bound remediation cycles; detect non-progress (M1 preserves maxCycles; M2 adds non-progress).
- Backoff for transient external errors (fold retry-policy knobs when implementing).
- Avoid expensive models for trivial lint/type failures when local tools suffice.
- No provider-specific coupling in shared contracts.
- Surface why a review/action was invoked and usage consumed when known (M3).

---

## 14. Security and safety rules

- Never put API keys, OAuth tokens, passwords, or credentials in source, docs, logs, fixtures, UI state, approvals, or chat output.
- Use existing `.env` / secret-management conventions (`docs/security-secrets.md`, `HUMAN_ACTIONS.md`).
- Require explicit human approval for secret-sensitive, OAuth-sensitive, production-sensitive, irreversible, or high-cost actions.
- Least privilege for external integrations.
- Destructive actions explicitly named and confirmable.
- Do not claim provider-level token/cost accuracy unless the provider reports it.

---

## 15. Documentation deliverables per milestone

Each milestone ends with:
1. Updated operator instructions (`HUMAN_ACTIONS.md` and/or autonomy operator guide)
2. Progress/handoff note stating what was validated vs assumed
3. No speculative “tests passed” claims without running them

---

## 16. What requires approval before coding

**Phase 0 (this document set):** complete — docs only.

**Before M1 implementation starts, approve:**

1. Locked defaults in §3 (or explicit overrides)
2. M1 scope in §7 (and out-of-scope list)
3. API/CLI shapes in §10 at the command/route level
4. Policy default matrix in §11
5. Confirmation to supersede UI-track “no core changes” for autonomy work

**Do not start M2+ automatically.** Complete, test, report, and wait at each boundary.

---

## 17. Implementation readiness checklist (for M1 kickoff)

- [ ] Human approved M1 scope and locked defaults
- [ ] Feature branch created from agreed base
- [ ] Start at M1.1 contracts with failing schema tests first
- [ ] No UI work until M1.6 CLI/API tests stable
- [ ] Stop at M1 review gate and produce handoff
