# Project State: Milestone A9 Complete

**Date:** 2026-07-14  
**Status:** COMPLETE

---

## Summary

ACP now exposes **Prometheus metrics**, ships **Kubernetes manifests**, and supports **webhook-driven Cursor agent completion** to reduce reliance on polling.

---

## Key deliverables

| Area | Detail |
|------|--------|
| Metrics | `GET /metrics` (control-plane), worker on port 9100 |
| K8s | `deploy/kubernetes/` full stack template |
| Cursor webhook | `POST /webhooks/cursor` resumes runs on `finished` |
| OTEL | Optional `docker compose --profile observability up` |

---

## Metrics endpoints

| Service | Endpoint | Enable |
|---------|----------|--------|
| control-plane | `http://localhost:3000/metrics` | always |
| worker | `http://localhost:9100/metrics` | `ACP_METRICS_PORT=9100` |

---

## Validation

```powershell
node scripts/resolve-pnpm.mjs test
curl http://127.0.0.1:3000/metrics
```

---

## Human-only

`ACP_CURSOR_WEBHOOK_SECRET` + webhook URL configuration — see [A9_PLANNING.md](A9_PLANNING.md).
