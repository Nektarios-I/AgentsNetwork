# Milestone A8 Planning: Async Completion & Production Foundations

**Date:** 2026-07-14  
**Status:** COMPLETE  
**Prerequisite:** [PROJECT_STATE_A7_COMPLETE.md](PROJECT_STATE_A7_COMPLETE.md)

---

## Mission

Complete async adapter run lifecycle for live Cursor/GitHub adapters, add cloud PR automation, and establish production deployment foundations.

---

## Delivered

### A8.1 — Adapter poll queue
- `adapter-poll` BullMQ queue + processor
- Polls `getStatus` until terminal state or timeout
- Re-queues `run-task` when adapter completes

### A8.2 — Run-task deferral
- Live `cursor-agent` and `copilot-pr` defer review while adapter is in flight
- Run state `waiting_for_external_event` with poll events

### A8.3 — Cursor cloud PR
- `ACP_CURSOR_AUTO_CREATE_PR=true` for cloud runtime
- PR URL captured in adapter references when available

### A8.4 — Production readiness
- `/ready` checks Redis connectivity
- [DEPLOYMENT.md](../../DEPLOYMENT.md) guide
- Poll tuning via `ACP_ADAPTER_POLL_INTERVAL_MS` / `ACP_ADAPTER_POLL_MAX_ATTEMPTS`

---

## Human-only

Live secrets unchanged. For cloud Cursor + auto PR:

```env
ACP_CURSOR_API_KEY=cursor_...
ACP_CURSOR_RUNTIME=cloud
ACP_CURSOR_AUTO_CREATE_PR=true
```

---

## Next (A9+)

- Kubernetes manifests
- Metrics export (Prometheus/OpenTelemetry)
- Webhook-driven Cursor completion (reduce polling)
