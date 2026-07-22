# Milestone A11 Planning: OpenTelemetry, External Redis & Release Automation

**Date:** 2026-07-15  
**Status:** COMPLETE  
**Prerequisite:** [PROJECT_STATE_A10_COMPLETE.md](PROJECT_STATE_A10_COMPLETE.md)

---

## Mission

Add opt-in OpenTelemetry trace export, production Helm flexibility for external Redis, and automated GHCR image publishing.

---

## Delivered

### A11.1 — OpenTelemetry SDK instrumentation
- `resolveOtelConfiguration()` in `@acp/config-loader`
- `initializeOpenTelemetry()`, `withSpan()`, Fastify HTTP spans in control-plane
- BullMQ job spans in worker processors
- Graceful shutdown flushes spans

### A11.2 — External Redis (Helm)
- `redis.externalUrl` skips in-cluster Redis deployment
- ConfigMap `ACP_REDIS_URL` points at external endpoint when set

### A11.3 — GHCR release workflow
- `.github/workflows/release-images.yml` publishes on `v*` tags

---

## Enable tracing locally

```bash
# Start collector + apps
ACP_OTEL_ENABLED=true docker compose --profile observability --profile full up --build
```

Host dev (collector on 4318):

```env
ACP_OTEL_ENABLED=true
ACP_OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318
ACP_OTEL_SERVICE_NAME=acp-control-plane
```

Collector logs exported spans via the `debug` exporter in `docker/otel-collector-config.yaml`.

---

## Helm external Redis

```bash
helm upgrade --install acp deploy/helm/acp \
  --set redis.enabled=true \
  --set redis.externalUrl=redis://your-managed-redis:6379
```

---

## Human-only

- Configure a production OTLP backend (Tempo, Honeycomb, Datadog, etc.) by replacing the collector `debug` exporter
- Push a `v*` tag to trigger GHCR image publish

---

## Next (A13+)

- Log correlation (trace_id in structured logs)
- Helm values for external OTLP endpoint
- SBOM generation (Syft) on release
