# Project State: Milestone A8 Complete

**Date:** 2026-07-14  
**Status:** COMPLETE

---

## Summary

Live Cursor and Copilot adapters now complete **asynchronously** via the `adapter-poll` queue. Review and orchestration resume only after the external agent finishes. Production deployment foundations added.

---

## Key deliverables

| Area | Detail |
|------|--------|
| Async polling | `adapter-poll` queue with configurable interval/timeout |
| Deferral | `waiting_for_external_event` until adapter terminal state |
| Cloud PR | `ACP_CURSOR_AUTO_CREATE_PR` for cloud Cursor runs |
| Readiness | `/ready` verifies Redis |
| Docs | [DEPLOYMENT.md](../../DEPLOYMENT.md) |

---

## Flow

```
run-task (live cursor/copilot, in-flight)
  → save waiting projection
  → adapter-poll (repeat until done)
  → run-task (evidence + review + orchestrate)
```

---

## Validation

```powershell
node scripts/resolve-pnpm.mjs test
node scripts/resolve-pnpm.mjs run test:e2e
```

---

## Human-only

Cloud live Cursor: `ACP_CURSOR_API_KEY` + `ACP_CURSOR_RUNTIME=cloud` — [docs/A7_CURSOR_AGENT_SETUP.md](../A7_CURSOR_AGENT_SETUP.md)
