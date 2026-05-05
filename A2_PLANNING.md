# Milestone A2 Planning: Operational Usability

**Date:** 2026-05-04  
**Status:** PLANNING PHASE (no implementation yet)  
**Based on:** Post-A1 repository analysis and developer experience assessment

---

## 1. Post-A1 Assessment

### What Works

- ✅ **Core vertical slice:** Task intake → adapter → evidence → orchestration → run projection (end-to-end data flow)
- ✅ **Contracts-first architecture:** Clean package boundaries with explicit types
- ✅ **Type safety:** Full TypeScript validation across monorepo
- ✅ **Test coverage:** 8 passing tests (unit + integration) for A1 slice
- ✅ **Adapter boundary:** CopilotPrAdapter implements WorkerAdapter contract correctly
- ✅ **Persistence layer:** Redis integration via RunProjectionStore works

### Developer Experience Issues

1. **No working local dev environment script**
   - Documentation says run 3 commands in 3 terminals but from context history shows multiple failed attempts
   - `pnpm -F apps-control-plane run dev` and `pnpm -F apps-worker run dev` have Exit Code 1 failures
   - `scripts/dev-up.sh` only sets up infrastructure (Redis + typecheck); does not start services
   - No single command to start the full stack

2. **Manual steps to run end-to-end**
   - Must start Redis separately (Docker, WSL, or local redis-server)
   - Must set environment variables (ACP_REDIS_URL, ACP_HTTP_PORT, etc.) manually
   - Must start control-plane and worker in separate terminals
   - No way to stop everything cleanly

3. **No easy way to trigger and inspect a task**
   - `scripts/run-local-task.ts` is a stub (just prints JSON)
   - Must use raw curl or HTTP client to POST to `/tasks`
   - No CLI tool to queue a task with defaults
   - Cannot easily see what happened to a run after queuing

4. **Observability gaps**
   - Logging interface exists (`packages/observability/logger.ts`) but is not integrated
   - Control-plane and worker use basic `console.log` and `console.error` instead
   - No structured logs in JSON format for tracing
   - No way to tail logs from worker processing
   - When things fail, no visibility into why

5. **Testing incomplete for real-world validation**
   - Integration tests are "light" (in-process, no actual servers)
   - Cannot validate the full HTTP → BullMQ → worker → Redis → HTTP cycle
   - No test that proves a task can be submitted, processed, and retrieved
   - Placeholder tests for aider-flow and local-sandbox-run are skipped

6. **Configuration not loaded at runtime**
   - Policy files exist in `config/` (default-review-policy.yaml, etc.) but are never loaded
   - Environment config scattered across startup locations
   - No `.env` example or documentation for required variables
   - Config loader package exists but is not wired into apps

7. **Error handling fragile**
   - Redis connection errors in control-plane and worker print but don't gracefully suggest fixes
   - Missing configuration variables fail with TypeScript errors, not helpful runtime messages
   - No retry logic for transient failures
   - Worker processor can fail silently on adapter errors

---

## 2. Biggest Remaining Usability Gaps

**Ranked by impact on practical development:**

1. **Cannot start local environment reliably** (CRITICAL)
   - Blocker for all local testing
   - Context history shows many failed attempts
   - Root cause not yet diagnosed (likely Redis URL, ports, or missing dependencies)

2. **Cannot trigger and observe a task easily** (HIGH)
   - Must write HTTP requests manually
   - Cannot see task result without complex introspection
   - Slows down development feedback loop

3. **No structured logging or observability** (HIGH)
   - Hard to debug failures
   - No trace of what happened in a run
   - Difficult to diagnose runtime issues

4. **Integration tests don't validate real execution** (MEDIUM)
   - Cannot prove end-to-end flow works
   - Light tests pass but actual servers may fail
   - Gap between "tests pass" and "system works"

5. **Configuration is hardcoded, not loaded** (MEDIUM)
   - Reduces flexibility
   - Makes it hard to test different policies
   - Not reproducible across environments

6. **No graceful error messages** (MEDIUM)
   - Users don't know why services fail
   - No guidance on how to fix issues
   - Increases support burden

---

## 3. Candidate A2 Milestone Options

### Option A: "Fix Dev Workflow" (Pragmatic)

**Focus:** Make local development actually work and fast.

**Scope:**

- Diagnose and fix runtime failures (Redis connectivity, port conflicts, etc.)
- Create `scripts/dev.sh` that starts entire stack in one command
- Create `scripts/dev-cli.ts` to easily trigger tasks and inspect runs
- Add proper error messages and diagnostics
- Integrate structured logging into both apps

**Validation:**

- Developers can run `bash scripts/dev.sh` and have a working system
- Can submit a task with `pnpm dev-cli task submit --name "test-task"`
- Can see task status immediately

**Pros:** Most impactful for day-to-day usability; unblocks everything else  
**Cons:** Doesn't add new features; focuses on operations

---

### Option B: "Observability & Debugging" (Insight-Driven)

**Focus:** Make failures visible and debuggable.

**Scope:**

- Wire up structured logging throughout control-plane and worker
- Add request/response tracing with correlation IDs
- Create a simple `pnpm dev-status` command to see all runs
- Add better error reporting and diagnostics
- Document logging format for log aggregation

**Validation:**

- All logs are JSON-structured with context
- Can trace a task through system with correlation ID
- Errors include helpful recovery suggestions

**Pros:** Makes debugging easier; helps diagnose Option A failures  
**Cons:** Doesn't fix the actual runtime issues; requires Option A first

---

### Option C: "End-to-End Validation" (Test-Driven)

**Focus:** Prove the system actually works end-to-end.

**Scope:**

- Create an e2e test that spins up servers, submits a task, waits for completion
- Add performance assertions (task should complete within X seconds)
- Test both happy path and error paths
- Document the test as a validation procedure

**Validation:**

- E2E test passes in CI and locally
- Developers can run `pnpm test:e2e` to validate deployment
- Catches regressions early

**Pros:** Provides confidence; catches real issues  
**Cons:** Requires Option A to work first; test infrastructure complexity

---

### Option D: "Configuration & Environment Hardening" (Ops-Driven)

**Focus:** Make the system reproducible and configurable.

**Scope:**

- Load policy files at runtime from `config/`
- Create `.env.example` with all required variables
- Wire up `packages/config-loader` to initialize services
- Add environment validation on startup
- Document deployment model for different environments

**Validation:**

- System loads policy from file and uses it
- Missing config detected early with helpful error
- Configuration is the same across dev/test/staging

**Pros:** Enables repeatability; needed for real adapters  
**Cons:** Doesn't solve immediate "can't start" problem; Option A still first

---

## 4. Recommended A2 Milestone

### **A2: "Operational Foundation for the Vertical Slice"**

**Combined approach leveraging Options A, B, and early C.**

**Rationale:**

- Option A (dev workflow) is **critical blocker**; must happen first
- Option B (observability) **enables debugging** of Option A
- Option C (e2e tests) **validates** that Option A+B actually work
- Option D (configuration) is important but less urgent; can be deferred or done in parallel with lower priority

**A2 focuses on:** Taking the working A1 slice and making it **actually usable and debuggable in local development** without expanding architecture or integrating real external services.

---

## 5. Proposed A2 Sub-Milestones

### **A2.1: Dev Environment Diagnosis & Repair** (Prerequisite)

**Goal:** Determine why servers fail on startup and fix blocking issues.

**Scope:**

- Create a diagnostic script that checks:
  - Node.js version and availability
  - pnpm availability and version
  - Redis connectivity (local or Docker)
  - Port availability (3000, 3001, 6379)
  - Required npm packages installed
- Document any issues found and how to resolve them
- Fix any configuration or environment issues blocking startup
- Update SETUP.md with actual working steps

**Acceptance Criteria:**

- Running `bash scripts/diagnose.sh` identifies all blockers
- Control-plane starts with `pnpm -F apps-control-plane run dev`
- Worker starts with `pnpm -F apps-worker run dev`
- Both apps report "ready" after startup
- Logs show successful Redis connection

**Validation:** Run the diagnostic script and successfully start both services

**Stop for review:** YES — if servers don't start cleanly, rest of A2 is blocked

---

### **A2.2: Structured Logging & Observability** (Foundation)

**Goal:** Add visibility into what's happening during execution.

**Scope:**

- Integrate `@acp/observability` logger into:
  - apps/control-plane startup and request handling
  - apps/worker job processing
- Output logs as JSON with context (runId, taskId, correlationId)
- Add console output formatting for development (human-readable)
- Document logging levels and format

**Acceptance Criteria:**

- All startup messages are structured logs (JSON)
- Task intake logs include taskId and runId
- Worker processing logs include jobId and correlationId
- Logs include timestamps and service name
- Logs can be piped to file for inspection

**Validation:** Run a task through the system and inspect logs for completeness

**Stop for review:** YES — validate logging provides useful debugging info

---

### **A2.3: Dev Stack Startup Script** (Usability)

**Goal:** Start the entire local environment with one command.

**Scope:**

- Create `scripts/dev.sh`:
  - Start Redis (via Docker or local redis-server)
  - Start control-plane in background with log capture
  - Start worker in background with log capture
  - Display startup summary (URLs, PIDs, log files)
  - Trap SIGINT to gracefully stop all services
- Create `scripts/dev-down.sh` to stop services cleanly
- Add `scripts/logs.sh` to tail logs from running services
- Document in README

**Acceptance Criteria:**

- Running `bash scripts/dev.sh` starts all services
- Services are ready within 10 seconds
- `bash scripts/dev-down.sh` stops all services without errors
- Logs are written to timestamped files in a `logs/` directory
- Can tail logs with `bash scripts/logs.sh`

**Validation:** Run dev.sh, verify services are running, check logs, run dev-down.sh, verify cleanup

**Stop for review:** YES — verify developer can actually run the system

---

### **A2.4: Task CLI Tool** (Developer Experience)

**Goal:** Make it easy to submit and inspect tasks without raw HTTP calls.

**Scope:**

- Create `scripts/dev-cli.ts` (or refactor existing `run-local-task.ts`):
  - `pnpm dev-cli task submit [--adapter copilot-pr] [--policy default]` → enqueues and shows runId
  - `pnpm dev-cli run status <runId>` → fetches and displays run state
  - `pnpm dev-cli run events <runId>` → displays all events for a run
  - `pnpm dev-cli run follow <runId>` → polls and displays run changes in real-time
- Make it work against the running local stack (HTTP client to control-plane)

**Acceptance Criteria:**

- `pnpm dev-cli task submit` successfully creates a task and returns runId
- `pnpm dev-cli run status <runId>` shows run state progression
- Task submitted with CLI actually processes (shows in worker logs)
- CLI is fast and easy to use

**Validation:** Submit a task with CLI, observe it process, retrieve final state

**Stop for review:** YES — verify CLI makes the workflow practical

---

### **A2.5: End-to-End Validation Test** (Confidence)

**Goal:** Prove the system works correctly under realistic conditions.

**Scope:**

- Create `tests/e2e/dev-stack.e2e.ts`:
  - Spin up control-plane and worker (or assume already running)
  - Submit a task via HTTP POST
  - Poll run status until completion
  - Assert run reaches a terminal state
  - Validate events were recorded
  - Measure end-to-end latency
- Add `pnpm test:e2e` script to package.json
- Document how to run e2e tests locally and in CI

**Acceptance Criteria:**

- E2E test passes when system is running locally
- Test exercises the full HTTP → queue → worker → HTTP cycle
- Test failure message clearly indicates what went wrong
- E2E test runs in under 30 seconds

**Validation:** Run e2e test locally and verify it passes; review test output

**Stop for review:** YES — E2E test is the final validation that A2 works

---

### **A2.6: Documentation & Hardening** (Completion)

**Goal:** Make A2 knowledge accessible and fix remaining rough edges.

**Scope:**

- Update README with:
  - A2 accomplishments (what's new)
  - "Quick start" section pointing to `scripts/dev.sh`
  - CLI examples and troubleshooting
- Update SETUP.md with actual working procedures
- Create DEVELOPMENT.md for developer guidelines (logging, environment, testing)
- Add `.env.example` file (even if minimal)
- Document known issues and workarounds from A2 work
- Do a final "clean start" test: delete node_modules, reinstall, run scripts/dev.sh

**Acceptance Criteria:**

- New developer can follow README and have working system in 5 minutes
- Documentation matches actual behavior (not outdated)
- All scripts work end-to-end from a clean workspace
- No manual workarounds required beyond documented setup

**Validation:** Have someone unfamiliar with the repo follow the docs and report issues

**Stop for review:** YES — before moving to A3, ensure A2 is reproducible and documented

---

## 6. Validation Strategy for A2

### Validation After Each Sub-Milestone

| Sub-Milestone | Validation Method                    | Success Criteria                             |
| ------------- | ------------------------------------ | -------------------------------------------- |
| A2.1          | Run diagnostic script                | All blockers identified and fixable          |
| A2.2          | Inspect logs from running task       | Logs are structured, traceable, complete     |
| A2.3          | `dev.sh` + `dev-down.sh` + `logs.sh` | Services start/stop cleanly; logs accessible |
| A2.4          | `pnpm dev-cli` commands work         | Task lifecycle visible and controllable      |
| A2.5          | `pnpm test:e2e` passes               | Full cycle works reliably                    |
| A2.6          | Clean-slate setup                    | New dev can follow docs and succeed          |

### Final A2 Validation (Go/No-Go)

**Success criteria for A2 complete:**

1. **Local startup:** `bash scripts/dev.sh` starts everything without errors
2. **Task submission:** `pnpm dev-cli task submit` successfully queues a task
3. **Observability:** Logs show complete task lifecycle with timestamps and context
4. **E2E coverage:** `pnpm test:e2e` validates the full path
5. **Documentation:** New developer can follow README and have working system
6. **Reproducibility:** Clean workspace install + dev.sh works every time

---

## 7. What to Commit/Tag/Document Now (Before A2 Starts)

### Git Actions

1. **Tag current commit:**

   ```bash
   git tag -a a1-complete -m "Milestone A1 complete: vertical slice with tests"
   git push origin a1-complete
   ```

2. **Create a branch for A2 work:**
   ```bash
   git checkout -b a2-operational-foundation
   ```

### Documentation to Create

1. ✅ **PROJECT_STATE_A1_COMPLETE.md** (already created)
   - What A1 delivered
   - Known limitations
   - How to continue from A1

2. **Create A2_PLANNING.md** (this document)
   - Save this planning document as reference during A2 implementation

3. **Update PROJECT_STATE_HANDOFF_ENV.md**
   - Add A2 planning summary
   - Link to this A2 planning document

4. **Add A2_CHECKLIST.md** (for tracking progress)
   - Simple checklist of A2.1 through A2.6 sub-milestones
   - Copy into each commit message to show progress

### Configuration to Consider

- Create `.env.example` (minimal, even if empty for now)
- Verify `config/` structure is correct for later A2.4+

### No Code Changes Yet

- Do not implement A2.1 through A2.6 during this planning phase
- Wait for user approval of this A2 plan before starting implementation

---

## 8. Request for User Review

**This A2 planning pass is complete. Please review and approve:**

### Questions for User

1. **Do you agree with the A2 focus?**
   - Is "operational usability" the right next step?
   - Should we delay real external adapter integration until A2 is solid?

2. **Do the proposed sub-milestones make sense?**
   - Is the order correct (diagnose → logging → dev scripts → CLI → E2E → docs)?
   - Should any sub-milestone be split, combined, or moved to A3?

3. **Acceptance criteria and validation:**
   - Are the success criteria clear and achievable?
   - Is the validation strategy sufficient?

4. **Timing and scope:**
   - Does A2 feel appropriately scoped (not too broad, not too narrow)?
   - Any sub-milestones you want to defer to A3?

5. **Blockers or constraints:**
   - Any known issues with the dev environment that should be prioritized?
   - Any constraints on changes to infrastructure (Docker, scripts, etc.)?

### What Happens Next

**If A2 plan is approved:**

- I will proceed with A2.1 (Dev Environment Diagnosis & Repair)
- Each sub-milestone will be implemented and validated before moving to the next
- Checkpoints at each sub-milestone for user review

**If changes needed:**

- I can adjust the plan based on your feedback
- We can rescope or reorder sub-milestones
- We can explore alternative approaches for any section

---

## Summary

**A2 mission:** Transform the working A1 vertical slice into a usable, observable, and reliable local development environment.

**Key principle:** Fix operational friction first (dev scripts, logging, E2E validation), defer architectural expansion and real external adapters to A3+.

**Timeline:** A2.1–A2.6 in sequence, with review gates between sub-milestones.

**Readiness:** All A1 code is committed, documented, and validated. Ready to proceed with A2 implementation upon user approval.

---

**Awaiting user review and approval to begin A2 implementation.**
