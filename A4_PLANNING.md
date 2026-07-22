# Milestone A4 Planning: Remediation Loops & Adapter Expansion

**Date:** 2026-07-14  
**Status:** COMPLETE  
**Prerequisite:** [PROJECT_STATE_A3_COMPLETE.md](PROJECT_STATE_A3_COMPLETE.md)

---

## Mission

Close the review → remediate → re-run loop with policy-enforced caps, while expanding adapter coverage for local development.

---

## Delivered (A4)

### A4.1 — Remediation policy caps
- `resolveActionWithRemediationPolicy()` enforces `policy.remediation.maxCycles`
- Orchestrator exposes `rawNextAction` vs capped `nextAction`

### A4.2 — Remediation queue & processor
- `remediation` BullMQ queue
- `processRemediationTask` calls `adapter.sendFollowup()` and re-queues `run-task`

### A4.3 — Run-task re-execution
- Loads existing projection for continuation attempts
- Reuses `adapterRunId` on remediation re-runs
- Appends events across cycles

### A4.4 — Stub review simulation
- `metadata.reviewSimulation: "remediate-once"` for dev/e2e
- `ACP_STUB_REVIEWER_VERDICT=request_changes` for forced remediation testing

### A4.5 — Aider adapter registration
- `workerAdapterId: aider` supported via `resolveWorkerAdapter`

### A4.6 — Tests & docs
- Unit: remediation policy + stub simulation
- E2E: full remediate-once → completed cycle

---

## Human-only (unchanged from A3)

Secrets for live GitHub/Perplexity — see [docs/A3_ENV_SETUP.md](docs/A3_ENV_SETUP.md).

---

## Next (A5+)

- GitHub PR comment remediation (live `sendFollowup` to PR)
- Additional adapters (claude-code, gemini-cli, continue)
- CI pipeline with live-secret gated jobs
- Production deployment model
