# Project State: Milestone A1 Complete

**Date:** 2026-05-04  
**Commit:** 878da78 (A1 complete: vertical slice with adapter boundary...)  
**Status:** COMPLETE AND VALIDATED

---

## Executive Summary

Milestone A1 delivered the first working vertical slice of the agent-supervised development workflow. The pipeline is functionally complete end-to-end from task intake through adapter execution, evidence collection, policy evaluation, and orchestrator decision-making.

- **Typecheck:** ✅ All 19 packages pass TypeScript validation
- **Tests:** ✅ 8 tests pass (6 unit, 2 integration)
- **Architecture:** ✅ Contracts-first monorepo with clean package boundaries
- **Deployability:** ⚠️ Works in isolation; not yet production-ready; local dev workflow still has friction

---

## What A1 Includes

### 1. Task Intake & Run Management

- **File:** `apps/control-plane/src/routes/tasks.route.ts`
- **Capability:** POST `/tasks` endpoint creates a task, initializes a run, enqueues a job, and returns run ID + status
- **Integration:** Uses shared `EventRepository` and `RunProjectionStore` for state persistence
- **Status:** WORKING

### 2. Worker Queue & Job Processing

- **Framework:** BullMQ (Node.js job queue backed by Redis)
- **Processor:** `apps/worker/src/processors/run-task.processor.ts`
- **Flow:**
  1. Pop job from queue
  2. Instantiate adapter (CopilotPrAdapter)
  3. Call `submitTask` → `getStatus` → `collectReferences`
  4. Build `EvidenceBundle` from adapter outputs
  5. Call `orchestrateRun` to compute next action
  6. Project run state and persist in Redis
- **Status:** WORKING

### 3. Adapter Boundary Pattern

- **Package:** `packages/adapter-copilot-pr`
- **Interface:** Implements `WorkerAdapter` contract
- **Methods:** `manifest()`, `submitTask(context)`, `getStatus(adapterRunId)`, `collectReferences(adapterRunId)`
- **Behavior:** Currently returns deterministic stubs for A1 testing (not yet integrated with real external service)
- **Integration:** Worker processor dynamically imports adapter at runtime to avoid compile-time circular dependencies
- **Status:** STUB IMPLEMENTATION, READY FOR REAL ADAPTER

### 4. Evidence Collection & Normalization

- **Package:** `packages/evidence`
- **Function:** `buildAdapterEvidenceBundle(input)` normalizes adapter outputs into internal `EvidenceBundle` contract
- **Key Fields:** level (minimal/partial/complete), references, logs, completeness metadata
- **Contract Source:** `@acp/contracts` defines `EvidenceBundle` shape
- **Status:** WORKING

### 5. Policy Engine & Orchestrator

- **Package:** `packages/orchestrator`
- **Components:**
  - `evaluateReviewGate`: Blocks approval if evidence is minimal, severity is high, etc.
  - `resolveNextAction`: Maps review verdict to next action (complete/retry/remediate/escalate)
  - `createTaskPlan`: Structures task evidence expectations
  - `orchestrateRun`: Combines all three to produce final `OrchestratorDecision`
- **Inputs:** Task, Run, EvidenceBundle, ReviewDecision, PolicyConfig
- **Output:** OrchestratorDecision with nextAction (affects run state transition)
- **Status:** WORKING

### 6. Run Projection & Persistence

- **Package:** `packages/persistence`
- **Store:** `RunProjectionStore` (Redis-backed)
- **Purpose:** Allows control-plane to hydrate worker-produced run state without direct inter-app communication
- **Data Model:** Minimal `RunProjection` (runId, state, updatedAt, synced events)
- **Integration:** Worker processor persists after orchestration; control-plane retrieves on GET `/runs/{id}`
- **Status:** WORKING

### 7. Test Coverage

- **Unit Tests:**
  - `packages/evidence/src/__tests__/adapter-evidence-builder.test.ts` (1 test)
  - `packages/orchestrator/src/__tests__/orchestrator.unit.test.ts` (4 tests)
  - `packages/persistence/src/__tests__/run-projection-store.test.ts` (1 test)
- **Integration Tests:**
  - `tests/integration/copilot-pr-flow.test.ts` (light integration: adapter → evidence → orchestrator)
  - `tests/integration/review-gate.test.ts` (review gate blocking logic)
- **Framework:** Vitest v4.1.5
- **Status:** COMPLETE

---

## Architecture Validation

### Package Boundaries (Respected)

- `@acp/contracts` — source-of-truth types (Task, Run, Event, EvidenceBundle, etc.)
- `@acp/evidence` — evidence normalization from adapter outputs
- `@acp/orchestrator` — policy evaluation and orchestration logic
- `@acp/persistence` — run state projection storage
- `@acp/adapter-copilot-pr` — adapter implementation
- `apps/control-plane` — HTTP API for task intake and run retrieval
- `apps/worker` — job processor linked to orchestrator logic

### Known Type Resolution Workarounds

1. **Dynamic adapter import:** Worker processor uses computed string imports to avoid compile-time module resolution during typecheck.
2. **Fastify logger casting:** Control-plane casts `app.log` to `any` to avoid typing mismatch with FastifyBaseLogger.
3. **Adapter SDK types:** Evidence builder uses `any` for adapter outputs to decouple from adapter-sdk pre-build coupling.
4. **Redis type isolation:** Persistence package defines a minimal local `Redis` type to avoid ioredis import at package boundary.

These workarounds are acceptable for A1 (they're narrow and localized); recommend addressing root causes in A2 or A3 if they become limiting.

---

## Known Limitations & Gaps (For A2)

### Runtime & Operations

- No local dev workflow script (users must start Redis, control-plane, worker separately)
- No observability/logging visibility during local development
- Redis setup is manual (WSL/Windows mismatch issues from earlier iterations)
- No easy way to trigger end-to-end flow (must use raw HTTP or script)
- Worker logs not persisted or easily accessible

### Adapter Integration

- Adapter is stubbed; does not yet call real external services (GitHub, Copilot API, etc.)
- No error handling for adapter timeouts or failures
- No retry logic specific to adapter failures

### Run Status & Visibility

- No dashboard or UI for run visibility
- Limited introspection: runs are opaque after job is enqueued
- No way to re-run a task without creating a new one
- Events stored in memory (EventRepository is not persistent across restarts)

### Configuration & Environment

- No centralized dev config script
- Policy files exist but are not dynamically loaded at runtime
- No environment-based configuration for local vs. staging vs. production

### Testing & Validation

- Integration tests are "light" (do not start actual servers)
- No end-to-end test that exercises full HTTP → queue → worker → HTTP response cycle
- No load or stress testing

---

## How to Continue from A1

### For A2 Planning

1. Read this file and [PROJECT_STATE_HANDOFF_ENV.md](PROJECT_STATE_HANDOFF_ENV.md) for environment setup details.
2. Review [docs/architecture.md](../architecture.md) for high-level design.
3. Inspect `apps/control-plane/src/routes/tasks.route.ts` and `apps/worker/src/processors/run-task.processor.ts` to understand the current data flow.
4. Check [packages/adapter-copilot-pr/src/copilot-pr.adapter.ts](../../packages/adapter-copilot-pr/src/copilot-pr.adapter.ts) to see the stub adapter pattern.

### For A2 Implementation

1. Ensure `pnpm -w install` and `pnpm -w run typecheck` pass before starting.
2. Run `pnpm test` to verify all A1 tests still pass.
3. Proposed A2 focus: **operational usability** (dev scripts, observability, end-to-end testing, local workflow hardening).
4. Do not yet expand into production deployment or multiple external adapters.

---

## Key Files & Responsibilities

| File                                                    | Package            | Purpose                        | Status        |
| ------------------------------------------------------- | ------------------ | ------------------------------ | ------------- |
| `apps/control-plane/src/routes/tasks.route.ts`          | control-plane      | Task intake                    | ✅ Working    |
| `apps/control-plane/src/routes/runs.route.ts`           | control-plane      | Run retrieval                  | ✅ Working    |
| `apps/worker/src/processors/run-task.processor.ts`      | worker             | Job processing + orchestration | ✅ Working    |
| `packages/adapter-copilot-pr/src/copilot-pr.adapter.ts` | adapter-copilot-pr | Adapter stub                   | ✅ Stub ready |
| `packages/evidence/src/adapter-evidence-builder.ts`     | evidence           | Evidence normalization         | ✅ Working    |
| `packages/orchestrator/src/orchestrator.ts`             | orchestrator       | Orchestration logic            | ✅ Working    |
| `packages/persistence/src/run-projection-store.ts`      | persistence        | Run state storage              | ✅ Working    |
| `packages/contracts/src/index.ts`                       | contracts          | Type definitions               | ✅ Stable     |

---

## Test Results (Latest)

```
Test Files  5 passed | 2 skipped (7)
      Tests  8 passed (8)
   Start at  16:33:09
   Duration  1.67s
```

All A1 slice tests passing. Placeholders for aider-flow and local-sandbox-run skipped (out of A1 scope).

---

## Next Steps for A2

A2 should focus on **operational usability** without expanding scope:

- Local dev workflow (start/stop scripts)
- Observability and logging for developers
- End-to-end HTTP → queue → worker validation
- Hardening assumptions from A1 before integrating real adapters

Do not yet implement:

- Real GitHub integration (reserved for later milestone)
- Production deployment (focus on local dev first)
- Multiple adapters (validate single-adapter workflow first)

---

## Sign-Off

A1 milestone is **COMPLETE** and **READY FOR HANDOFF**.

Commit: `878da78`  
Timestamp: 2026-05-04  
Next Milestone: A2 (Operational Usability)
