# Project State: Milestone A12 Complete

**Date:** 2026-07-15  
**Status:** COMPLETE

---

## Summary

ACP counters now export over **OTLP metrics** alongside Prometheus scrape, ships a **bundled otel-collector** for K8s/Helm, and **cosign-signs** GHCR release images.

---

## Key deliverables

| Area | Detail |
|------|--------|
| OTLP metrics | Bridged from in-memory counters every 15s |
| Collector | `deploy/kubernetes/otel-collector.yaml` + Helm template |
| Cosign | Keyless signing on `v*` tag publish |

---

## Validation

```powershell
node scripts/resolve-pnpm.mjs test
```

---

## Human-only

Point collector exporters at your OTLP backend and verify cosign signatures after release — see [A12_PLANNING.md](A12_PLANNING.md).
