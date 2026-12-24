# Project State: Milestone A11 Complete

**Date:** 2026-07-15  
**Status:** COMPLETE

---

## Summary

ACP now supports **opt-in OpenTelemetry tracing**, **external Redis in Helm**, and **GHCR image publishing** on version tags.

---

## Key deliverables

| Area | Detail |
|------|--------|
| OTEL traces | `ACP_OTEL_ENABLED=true` → OTLP HTTP export |
| HTTP spans | Fastify hooks in control-plane |
| Queue spans | `withSpan` around BullMQ processors |
| External Redis | Helm `redis.externalUrl` |
| Release | `release-images.yml` on `v*` tags |

---

## Validation

```powershell
node scripts/resolve-pnpm.mjs test
```

---

## Human-only

Enable OTEL in production with your OTLP endpoint and push `v*` tags for GHCR — see [A11_PLANNING.md](A11_PLANNING.md).
