# Project State: Milestone A4 Complete

**Date:** 2026-07-14  
**Status:** COMPLETE

---

## Executive Summary

Milestone A4 implements **policy-capped remediation loops**: when a reviewer requests changes, the worker dispatches follow-up instructions to the adapter, increments the attempt counter, and re-runs the task until approval or `maxCycles` escalation.

---

## What A4 Delivered

- **Remediation policy** in orchestrator (`maxCycles`, `enabled`)
- **`remediation` queue** — `sendFollowup` + re-queue `run-task`
- **Run continuation** — reuses adapter run ID across attempts
- **Stub simulation** — `metadata.reviewSimulation: "remediate-once"` for testing without secrets
- **Aider adapter** — `workerAdapterId: aider` registered
- **Tests** — unit, integration, e2e remediation cycle

---

## Remediation flow

```
run-task (attempt 0)
  → review: request_changes
  → orchestrator: remediate (if under maxCycles)
  → remediation job: sendFollowup + attempt++
  → run-task (attempt 1)
  → review: approve
  → completed
```

---

## Human-only (still)

Live GitHub PR comments / Perplexity API — see [docs/A3_ENV_SETUP.md](docs/A3_ENV_SETUP.md).

---

## Next (A5+)

- Live PR comment remediation via GitHub API
- More adapters wired (claude-code, gemini-cli)
- CI with optional live integration jobs
