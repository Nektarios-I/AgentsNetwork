# ACP Autonomy and Operator — Gap Audit

**Status:** Phase 0 complete (planning only; no production code changes)  
**Date:** 2026-07-25  
**Branch context:** post-A21/A22 operational foundation  
**Companion docs:**
- [ACP_AUTONOMY_AND_OPERATOR_IMPLEMENTATION_PLAN.md](./ACP_AUTONOMY_AND_OPERATOR_IMPLEMENTATION_PLAN.md)
- [ACP_AUTONOMY_AND_OPERATOR_TEST_STRATEGY.md](./ACP_AUTONOMY_AND_OPERATOR_TEST_STRATEGY.md)

This audit distinguishes **existing**, **partial/scaffolded**, **missing**, and **duplicated/conflicting** concepts against the autonomy/operator product objectives (risk tiers, first-class approvals, long-running worker/reviewer collaboration, human clarification/manual actions, cost/usage control, CLI/API parity, UI parity).

---

## 1. Executive assessment

ACP already has a working **worker → evidence → reviewer → remediation → worker** loop with Redis-durable run projections, policy-capped remediation cycles, async adapter polling/webhooks, and a CLI/UI observation surface. It remains a **review-gated batch orchestrator**, not a human-supervised long-running operator system.

Largest structural gaps:

| Gap | Impact |
|-----|--------|
| No first-class human interrupt model | `escalated` is terminal; no durable pause for approval, clarification, or manual action with deterministic resume |
| No approval records | “approve” is a reviewer verdict / next-action, not an auditable human authorization object |
| No explicit risk tiers | Review `severity` is often confused with task/action risk; risk is not a policy input |
| No usage/cost ledger | Adapters and Perplexity reviewer expose no provider-neutral usage recording path |
| Policy catalog overclaims | Several YAML fields/profiles are not enforced at runtime |
| Task durability hole | Full `Task` is process-local; Redis projections keep `taskId` only — blocks reliable human-resume after control-plane restart |

**Verdict:** Source evidence supports starting with **Milestone 1 = risk tiers + durable approvals + human clarification/manual-action state machine**. Hardening the remediation loop alone would still dead-end at terminal `escalated`.

---

## 2. Architecture confirmed in repo

```
Human / CLI / UI
       │
       ▼
control-plane (Fastify)
  POST /tasks → enqueue run-task
  GET  /runs, /events, /logs
  POST /webhooks/github, /webhooks/cursor
       │
       ▼
Redis + BullMQ
  run-task, review-task (stub), remediation, adapter-poll, sync-events
       │
       ▼
worker + adapters → evidence → reviewer → orchestrator + policy gates
       │
       ▼
RunProjection (Redis) + events + webhook envelopes
```

Primary references:
- `PROJECT_HANDOFF_A21.md`
- `AGENTS.md`
- `docs/architecture.md`
- `docs/orchestration-lifecycle.md`

---

## 3. Contract inventory (exact names)

| Concern | Schema / type | File | Status |
|---------|---------------|------|--------|
| Task | `TaskSchema`, `Task` | `packages/contracts/src/task.schema.ts` | Existing; no `risk_tier` |
| Run / state | `RunStateSchema`, `RunSchema`, `Run` | `packages/contracts/src/run.schema.ts` | Existing; no awaiting-human states |
| Review decision | `ReviewVerdictSchema`, `ReviewSeveritySchema`, `ReviewDecisionSchema`, `ReviewRequestSchema` | `packages/contracts/src/review.schema.ts` | Existing structured review |
| Policy | `PolicyConfigSchema`, `PolicySeverityThresholdSchema` | `packages/contracts/src/policy.schema.ts` | Existing; risk matrix missing |
| Evidence | `EvidenceLevelSchema`, `EvidenceBundleSchema` | `packages/contracts/src/evidence.schema.ts` | Existing |
| Events | `EventTypeSchema`, `EventSchema` | `packages/contracts/src/event.schema.ts` | Existing; no approval/human-input events |
| Agent/adapter | `AdapterManifestSchema`, `ExecutionContextSchema` | `packages/contracts/src/agent.schema.ts` | Existing |
| Remediation | No standalone contract; `NextAction = "remediate"` | `packages/orchestrator/src/next-action-resolver.ts` | Partial |
| Approval record | — | — | **Missing** |
| Human request / manual action | — | — | **Missing** |
| Risk tier | — | — | **Missing** (do not reuse `ReviewSeverity`) |
| Usage / budget | — | — | **Missing** |
| Webhook envelope | Persistence-only, not a shared contract type | `packages/persistence/src/webhook-delivery-store.ts` | Existing ops feature |

Exports: `packages/contracts/src/index.ts`.

---

## 4. Run state machine — declared vs practiced

### 4.1 Declared states (`RunStateSchema`)

`created → validated → queued → submitted → running → waiting_for_external_event / collecting_evidence → review_pending → review_in_progress → review_completed → remediation_requested / approved / escalated → completed`

Terminal: `completed`, `failed`, `cancelled`, `escalated`.

Authoritative transition table: `packages/orchestrator/src/lifecycle.ts` (`AllowedTransitions`).  
Enforcement helper: `packages/orchestrator/src/state-machine.ts` (`transitionRunState`).

### 4.2 Practiced behavior (worker)

`apps/worker/src/processors/run-task.processor.ts`:
- `projectRunState("complete")` maps directly to **`completed`**, skipping `approved`.
- Review intermediate states (`review_pending`, `review_in_progress`, `review_completed`) are not consistently persisted around the inline review call.
- `review-task` queue exists (`packages/worker-queues`, `apps/worker/src/processors/review-task.processor.ts`) but is a **stub**; real review executes inline in `run-task`.

### 4.3 Actors

Actors are implicit (`source: "worker"`, adapter ids, webhook sources). There is no typed current actor, assignee, or human attention owner on the run projection.

---

## 5. Capability matrix (A–G)

### A. Risk-tiered execution policies

| Aspect | Classification | Evidence |
|--------|----------------|----------|
| Review severity enum | Existing | `ReviewSeveritySchema`: `none\|low\|medium\|high\|critical` |
| Task/action risk tier | **Missing** | `TaskSchema` has no `risk_tier` |
| Risk → autonomy matrix | **Missing** | No policy section mapping risk to approval/retry/budget |
| Task-level tightening only | **Missing** | No floor/override model |
| Confusion with severity | **Conflict risk** | Severity is reviewer-output metadata, not execution risk |

### B. First-class approval records

| Aspect | Classification | Evidence |
|--------|----------------|----------|
| Reviewer verdict `approve` / `approve_with_notes` | Existing | `ReviewVerdictSchema` |
| Run state `approved` / event `run_approved` | Partial | Declared; worker often jumps to `completed` |
| Durable `ApprovalRecord` | **Missing** | No schema, store, API, or CLI |
| `approve_with_constraints` | **Missing** | — |
| Invalidation on evidence change | **Missing** | — |
| Audit history for human decisions | **Missing** | Events can carry payloads but no approval entity |

### C. Long-running worker/reviewer collaboration

| Aspect | Classification | Evidence |
|--------|----------------|----------|
| Remediation loop | Existing | A4; `remediation.processor.ts`; `resolveActionWithRemediationPolicy` |
| `maxCycles` | Existing | `PolicyConfig.remediation.maxCycles` (default 3; local-dev 5; strict 2) |
| Async adapter wait/poll | Existing | `waiting_for_external_event`, `adapter-poll.processor.ts` |
| Explicit cycle number + reason on projection | Partial | `Run.currentAttempt` only |
| Structured finding classes | Partial | String arrays `blockingIssues` / `nonBlockingIssues`; no finding objects |
| Non-progress / duplicate remediation detection | **Missing** | Escalates only on `currentAttempt >= maxCycles` |
| Compact context strategy | **Missing** | No collaboration summary / artifact refs compaction |
| Visible phase/actor/next-action packet | Partial | `RunProjection.nextAction` + events; UI shows raw status |

### D. Human clarification and manual-action workflow

| Aspect | Classification | Evidence |
|--------|----------------|----------|
| Terminal escalate | Existing | `NextAction` / run state / event |
| `HUMAN_ACTIONS.md` checklist | Existing (docs only) | UI Guide `/api/human-actions` read-only |
| Structured `HumanRequest` | **Missing** | — |
| Non-terminal waiting states | **Missing** | — |
| Answer / defer / reject / resume APIs | **Missing** | No cancel/resume routes either |
| Secret-safe entry path | Docs only | `.env` conventions; no runtime attestation model |

### E. Cost and usage control

| Aspect | Classification | Evidence |
|--------|----------------|----------|
| Provider usage recording | **Missing** | No matches in `packages/reviewer-perplexity` for usage/token/cost |
| Adapter SDK usage hook | **Missing** | `AgentAdapter` has no typed usage fields (`packages/adapter-sdk`) |
| Budget policy | **Missing** | — |
| Opt-in / unavailable honesty | **Missing** | — |
| UI/CLI cost views | **Missing** | — |

### F. CLI/API/operator surface

| Aspect | Classification | Evidence |
|--------|----------------|----------|
| Task submit / run observe / webhook ops | Existing | `scripts/dev-cli.mjs`; control-plane routes |
| Approvals / questions / cancel / resume / usage | **Missing** | — |
| Structured JSON operator packet for waiting runs | Partial | Raw run JSON only |

Control-plane routes today (`apps/control-plane/src/routes/`):
- `tasks.route.ts` — `POST /tasks`, `GET /tasks/:taskId` (memory)
- `runs.route.ts` — `GET /runs`, `GET /runs/:runId`, events
- `run-logs.ts` — adapter log tail
- `webhooks.route.ts` — GitHub/Cursor + deliveries/replay
- `health.route.ts`

### G. UI parity

| Aspect | Classification | Evidence |
|--------|----------------|----------|
| Observation UI (stack, runs, logs, webhooks, policies, tools) | Existing | `apps/acp-ui` UI-1…UI-6 |
| CLI bridge constraint | Existing | `apps/acp-ui/src/cli-runner.ts` |
| Attention Required inbox | **Missing** | — |
| Approval / question forms | **Missing** | — |
| Risk-aware task create | **Missing** | — |
| Usage/budget UI | **Missing** | — |
| Browser E2E for UI | **Missing** | Unit/route tests only (`apps/acp-ui/tests`) |

Note: `UI_PLANNING.md` historically forbade core package changes for the UI track. This autonomy program **supersedes** that constraint for autonomy features (core-first vertical slices, then UI).

---

## 6. Policy reality vs YAML catalog

### 6.1 Loaded / schema-backed (`PolicyConfigSchema`)

Files:
- `config/policies/default-review-policy.yaml`
- `config/policies/strict-review-policy.yaml`
- `config/policies/local-dev-policy.yaml`

Mapped by `packages/config-loader/src/policy-config.ts`.

Effective gates (runtime):
- Evidence minimum (`evaluateReviewGate`)
- Blocking verdicts/severities
- Remediation `maxCycles` / explicit blocking issues
- GitHub check summary / required checks / fail block (`github-check-gate.ts`)

### 6.2 Declared but weakly enforced or discarded

| Field / file | Issue |
|--------------|-------|
| `review.autoApproveMaxSeverity` | Parsed; not consulted by `evaluateReviewGate` / `orchestrateRun` |
| `confidence.minimumForAutoApproval` | Parsed; not consulted for auto-complete decisions |
| `requireChangeSummary` / `requireWorkerSummary` | Present in YAML; not in `PolicyConfigSchema` → discarded on map |
| `config/policies/escalation-policy.yaml` | Not represented in schema/mapper; design artifact |
| `config/policies/retry-policy.yaml` | Not represented; BullMQ queues lack attempts/backoff from this file |

**Duplication / conflict risk:** docs and imported planning prose describe richer approval thresholds than the live gate implements. Treat runtime orchestrator + schema as source of truth until policy wiring is completed.

---

## 7. Persistence and durability

### 7.1 Durable (Redis)

| Store | Key pattern | File |
|-------|-------------|------|
| Run projection | `run-projection:<runId>` + `run-projection:index` | `packages/persistence/src/run-projection-store.ts` |
| Adapter run record | `adapter-run:<adapterRunId>` | `adapter-run-record-store.ts` |
| Webhook dedup/envelope | `webhook:dedup:*`, `webhook:envelope:*`, index | `webhook-delivery-store.ts` |
| BullMQ jobs | queue keys | `packages/worker-queues` |

`RunProjection` fields today: `run`, `adapterRunId`, `evidenceBundleId`, `evidenceLevel`, `nextAction`, `workerSummary`, `events`, `updatedAt`.

### 7.2 Process-local only

`TaskRepository`, `RunRepository`, `EventRepository`, `ArtifactRepository` — in-memory Maps (`packages/persistence/src/*-repository.ts`).

### 7.3 Migration / resume risks

1. **Task body not on projection** — human resume after CP restart cannot reconstruct full task from Redis alone.
2. **Evidence bundle** — summary/ids in metadata; full bundle not separately durable.
3. **Scaffold CLI adapter** in-memory child handles do not survive process restart.
4. **Redis data-loss** has no alternate durable store.

---

## 8. Reviewer and remediation path details

### 8.1 Reviewer

- Live/stub factory: `packages/reviewer-perplexity/src/reviewer-factory.ts`
- Live client: `perplexity-reviewer.ts`, `response-parser.ts`, `verdict-normalizer.ts`
- Output: `ReviewDecision` (verdict, severity, confidence, summary, reasons, blocking/nonBlocking issues, recommendedActions, flags, evidenceReferences)
- No finding ID / category / location / resolution state
- No usage capture from provider response

### 8.2 Remediation

1. `resolveNextAction` → `"remediate"` for `needsRemediation` / `request_changes`
2. `resolveActionWithRemediationPolicy` enforces `maxCycles` via `run.currentAttempt`
3. Worker writes `remediation_requested`, queues remediation
4. `processRemediationTask` sends follow-up, increments attempt, requeues `run-task`

Key files:
- `packages/orchestrator/src/next-action-resolver.ts`
- `packages/orchestrator/src/remediation-policy.ts`
- `packages/orchestrator/src/remediation-instructions.ts`
- `apps/worker/src/processors/remediation.processor.ts`

### 8.3 Escalation

`shouldEscalate` / verdict `escalate` / reject / exhausted remediation → `NextAction = "escalate"` → terminal `escalated`. No structured human packet, assignment, deadline, or resume.

---

## 9. CLI and UI surface snapshot

### CLI (`scripts/dev-cli.mjs`)

Existing:
- `task submit`
- `run status|events|follow|logs|list`
- `webhook list|replay`

Terminal states set includes `escalated` as terminal.

Missing for autonomy: risk options, approvals, questions/manual-actions, cancel/resume, usage/policy inspect, structured waiting packet.

### UI (`apps/acp-ui`)

Pages: Home, Stack, New Task, Runs, Run Detail, Logs, Webhooks, Tools, Policies, Guide.

Bridge: browser → Fastify UI → spawn `scripts/*.mjs` / local control-plane HTTP.

Cannot: approve, answer questions, cancel/resume, show Attention Required, display budgets, intervene in remediation cycles.

---

## 10. Test coverage relevant to autonomy

Existing strengths:
- Remediation: `tests/integration/a4-remediation.test.ts`
- Review gate / checks: `tests/integration/review-gate.test.ts`, `a18-log-offsets-check-allowlist.test.ts`
- Async adapters / logs / webhooks: A16–A21 integration tests
- E2E stub stack: `tests/e2e/dev-stack.e2e.ts` (submit, poll, remediate-once)
- UI route/unit tests: `apps/acp-ui/tests/*`

Gaps:
- No approval / human-request / risk-tier tests
- No restart+resume-through-human-wait tests
- No usage/budget tests
- No browser UI E2E
- No cancel/resume operator tests

Full matrix: [ACP_AUTONOMY_AND_OPERATOR_TEST_STRATEGY.md](./ACP_AUTONOMY_AND_OPERATOR_TEST_STRATEGY.md).

---

## 11. Concepts to reuse (do not reinvent)

1. `AllowedTransitions` / `transitionRunState` — extend states.
2. `ReviewDecision` + review/GitHub gates — keep machine review path.
3. `RunProjection` + event append — extend; add sibling Redis stores (pattern: webhook delivery store).
4. `NextAction` — add `await_approval` / `await_human`.
5. `EventType` — add explicit approval/human-input events (do not overload `run_escalated`).
6. Policy profiles — extend schema; wire dead fields where intent matches (`autoApproveMaxSeverity`, confidence).
7. CLI bridge UI — CLI/API first, then UI wrappers.
8. Remediation `maxCycles` — preserve; layer non-progress detection later (M2).

---

## 12. Naming conflicts to avoid

| Existing term | Meaning today | Do not overload for |
|---------------|---------------|---------------------|
| `severity` | Reviewer finding severity | Task/action `risk_tier` |
| `approve` (verdict) | Machine reviewer decision | Human `ApprovalRecord` decision |
| `approved` (run state) | Lifecycle waypoint | Full approval audit object |
| `escalated` | Terminal handoff | Resumable waiting (use new states) |
| `waiting_for_external_event` | Adapter/webhook wait | Human wait |
| `currentAttempt` | Remediation/attempt counter | Distinct collaboration `cycle` metadata (M2 may formalize) |

---

## 13. Recommended first milestone (audit conclusion)

Implement **M1: Risk tiers + first-class approval records + human clarification/manual-action state machine**.

Rationale from source evidence:
- Remediation loop already exists (A4+).
- Human-supervised autonomy does not.
- Without non-terminal human waits + durable approvals, longer collaboration (M2) and budgets (M3) still cannot safely interrupt or authorize consequential actions.

See implementation plan for sequence, file list, defaults, and stop gates.
