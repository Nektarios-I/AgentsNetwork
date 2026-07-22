# Milestone A9 Planning: Metrics, Kubernetes & Cursor Webhooks

**Date:** 2026-07-14  
**Status:** COMPLETE  
**Prerequisite:** [PROJECT_STATE_A8_COMPLETE.md](PROJECT_STATE_A8_COMPLETE.md)

---

## Mission

Add production observability, Kubernetes deployment manifests, and webhook-driven Cursor completion to reduce polling.

---

## Delivered

### A9.1 — Prometheus metrics
- In-memory counters with Prometheus text export
- `GET /metrics` on control-plane
- Worker metrics server on `ACP_METRICS_PORT` (default off; set `9100` in k8s)

### A9.2 — Kubernetes manifests
- `deploy/kubernetes/` — namespace, redis, control-plane, worker, ingress, configmap, secret template

### A9.3 — Cursor webhook completion
- `POST /webhooks/cursor` with optional `ACP_CURSOR_WEBHOOK_SECRET`
- Applies terminal status → resumes `run-task` without waiting for poll timeout
- `adapter-poll` skips when completion already recorded

### A9.4 — OTEL collector (optional)
- `docker-compose --profile observability` starts otel-collector
- `docker/otel-collector-config.yaml`

---

## Human-only

```env
ACP_CURSOR_WEBHOOK_SECRET=your-random-secret
```

Configure Cursor (or your automation) to POST completion payloads to `https://<host>/webhooks/cursor`.

Payload example:

```json
{
  "runId": "run-...",
  "adapterRunId": "cursor-run-...",
  "status": "finished",
  "pullRequestUrl": "https://github.com/org/repo/pull/1"
}
```

---

## Next (A11+)

- Full OpenTelemetry SDK instrumentation in apps
- Helm values for external Redis / managed secrets
- Image signing and release automation
