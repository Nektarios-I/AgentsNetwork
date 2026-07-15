# Milestone A12 Planning: OTLP Metrics, OTEL Collector & Cosign

**Date:** 2026-07-15  
**Status:** COMPLETE  
**Prerequisite:** [PROJECT_STATE_A11_COMPLETE.md](PROJECT_STATE_A11_COMPLETE.md)

---

## Mission

Export in-memory ACP counters over OTLP metrics, bundle an otel-collector for Kubernetes/Helm, and sign release images with cosign.

---

## Delivered

### A12.1 — OTLP metrics export
- `metricsEndpoint` in `resolveOtelConfiguration()`
- `initializeOtelMetrics()` + bridge on `getProcessMetrics()` counters
- Prometheus `/metrics` scrape unchanged (dual export)

### A12.2 — Bundled otel-collector
- `deploy/kubernetes/otel-collector.yaml`
- Helm template `otel-collector.yaml` via `otel.collector.enabled`

### A12.3 — Cosign image signing
- `release-images.yml` signs pushed GHCR digests with keyless cosign

---

## Enable bundled collector in Helm

```bash
helm upgrade --install acp deploy/helm/acp \
  --set otel.collector.enabled=true \
  --set otel.enabled=true
```

---

## Human-only

- Replace collector `debug` exporter with your production OTLP backend
- Verify cosign signatures: `cosign verify ghcr.io/<org>/<repo>/acp-control-plane:<tag>`

---

## Next (A14+)

- Scaffold adapter live backends (`claude-code`, `gemini-cli`, `continue`)
- GitHub PR status checks integration
- Run history API (optional, for UI thread consumption)
