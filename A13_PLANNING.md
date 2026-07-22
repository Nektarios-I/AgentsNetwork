# Milestone A13 Planning: Log Correlation, External OTLP & SBOM

**Date:** 2026-07-15  
**Status:** COMPLETE  
**Prerequisite:** [PROJECT_STATE_A12_COMPLETE.md](PROJECT_STATE_A12_COMPLETE.md)

---

## Mission

Correlate structured logs with OTEL traces, support managed OTLP backends in Helm, and attach SBOMs to release images.

---

## Delivered

### A13.1 — Log/trace correlation
- `trace_id` and `span_id` injected into JSON and pretty logs when an active span exists
- Works automatically inside `withSpan` and BullMQ job spans

### A13.2 — External OTLP endpoint (Helm)
- `otel.externalEndpoint` overrides in-cluster collector URL
- Use with `otel.enabled=true` and `otel.collector.enabled=false`

### A13.3 — SBOM on release
- Syft SPDX JSON generated per image in `release-images.yml`
- Uploaded as GitHub Actions artifacts (90-day retention)

---

## Helm external OTLP example

```bash
helm upgrade --install acp deploy/helm/acp \
  --set otel.enabled=true \
  --set otel.collector.enabled=false \
  --set otel.externalEndpoint=https://otlp.example.com:4318
```

---

## Next (A15+)

- Live backends for scaffold adapters (`claude-code`, `gemini-cli`, `continue`)
- GitHub check status aggregation on run completion gate
- UI milestone integration (separate thread)
