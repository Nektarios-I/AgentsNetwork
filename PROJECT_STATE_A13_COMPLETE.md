# Project State: Milestone A13 Complete

**Date:** 2026-07-15  
**Status:** COMPLETE

---

## Summary

Structured logs now include **trace correlation fields**, Helm supports **external OTLP endpoints**, and release builds produce **Syft SBOM artifacts**.

---

## Key deliverables

| Area | Detail |
|------|--------|
| Log correlation | `trace_id` / `span_id` in JSON logs when OTEL span active |
| External OTLP | Helm `otel.externalEndpoint` |
| SBOM | Syft SPDX JSON on `v*` tag publish |

---

## Validation

```powershell
node scripts/resolve-pnpm.mjs test
```

---

## Note

UI work (`apps/acp-ui/`) is tracked in a separate thread — not part of A13.
