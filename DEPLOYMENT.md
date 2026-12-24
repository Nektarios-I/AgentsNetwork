# Deployment Guide

Production-oriented deployment notes for Agent Control Plane.

## Components

| Service | Role | Default port |
|---------|------|--------------|
| `control-plane` | HTTP API, webhooks, task intake | 3000 |
| `worker` | BullMQ processors (run-task, adapter-poll, remediation, sync-events) | n/a |
| `redis` | Queues + run projections | 6379 |

## Local production-like stack

```powershell
# Redis via Docker
docker compose up -d redis

# Bootstrap + start apps on host
node scripts/bootstrap.mjs
node scripts/dev.mjs
```

`docker-compose.yml` ships Redis 7 with healthcheck. Apps run on the host (Windows-friendly workflow).

## Health endpoints

| Endpoint | Purpose |
|----------|---------|
| `GET /health` | Liveness — process is up |
| `GET /ready` | Readiness — Redis reachable |

Use `/ready` for load balancer and orchestrator health checks.

## Required secrets (live mode)

See:
- [docs/A3_ENV_SETUP.md](docs/A3_ENV_SETUP.md) — GitHub, Perplexity
- [docs/A7_CURSOR_AGENT_SETUP.md](docs/A7_CURSOR_AGENT_SETUP.md) — Cursor agent

## Async adapter polling (A8)

Live `cursor-agent` and `copilot-pr` runs defer review until the adapter finishes.

| Variable | Default | Purpose |
|----------|---------|---------|
| `ACP_ADAPTER_POLL_INTERVAL_MS` | `5000` | Delay between poll attempts |
| `ACP_ADAPTER_POLL_MAX_ATTEMPTS` | `120` | Max polls before timeout (~10 min at 5s) |

Worker queues involved: `run-task` → `adapter-poll` → `run-task` (resume).

## Cursor cloud PR automation

```env
ACP_CURSOR_RUNTIME=cloud
ACP_CURSOR_AUTO_CREATE_PR=true
ACP_CURSOR_API_KEY=cursor_...
```

Cloud runs use `owner/name` from task `targetRepository` as the repo slug.

## Metrics (A9)

| Endpoint | Service |
|----------|---------|
| `GET /metrics` | control-plane (port 3000) |
| `GET /metrics` | worker when `ACP_METRICS_PORT=9100` |

Key counters: `acp_tasks_submitted_total`, `acp_runs_completed_total`, `acp_adapter_poll_*`, `acp_webhooks_*`.

## Cursor webhook completion (A9)

POST terminal status to `/webhooks/cursor` to resume runs without waiting for poll timeout.

```env
ACP_CURSOR_WEBHOOK_SECRET=your-secret
```

Payload must include `runId` and `status` (`finished`, `error`, etc.).

## Kubernetes (A9)

```bash
kubectl apply -f deploy/kubernetes/namespace.yaml
kubectl apply -f deploy/kubernetes/configmap.yaml
kubectl apply -f deploy/kubernetes/secret.example.yaml  # edit secrets first
kubectl apply -f deploy/kubernetes/redis.yaml
kubectl apply -f deploy/kubernetes/control-plane.yaml
kubectl apply -f deploy/kubernetes/worker.yaml
```

Or apply the full stack (including ServiceMonitor) with kustomize:

```bash
kubectl apply -k deploy/kubernetes/
```

Build/push `acp/control-plane:latest` and `acp/worker:latest` images before deploy (see **Container images** below).

## Container images (A10)

```bash
node scripts/build-images.mjs
# or: pnpm run build:images
```

Multi-target `Dockerfile` builds both services from the monorepo workspace.

### Docker Compose full stack

```bash
docker compose --profile full up --build
```

Runs Redis + control-plane (port 3000) + worker metrics (port 9100).

### Helm

```bash
helm upgrade --install acp deploy/helm/acp \
  --set images.controlPlane=<registry>/acp-control-plane:<tag> \
  --set images.worker=<registry>/acp-worker:<tag> \
  --set serviceMonitor.enabled=true
```

Use `secrets.existingSecretName` when secrets are managed outside the chart.

## Prometheus Operator (A10)

`deploy/kubernetes/servicemonitor.yaml` scrapes `/metrics` on control-plane and worker.
Requires Prometheus Operator CRDs. Enable via Helm with `serviceMonitor.enabled=true`.

## Optional OpenTelemetry collector

```bash
docker compose --profile observability up -d
```

Enable trace export from apps:

```env
ACP_OTEL_ENABLED=true
ACP_OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318
```

With the full container stack:

```bash
ACP_OTEL_ENABLED=true docker compose --profile observability --profile full up --build
```

Spans cover HTTP requests (control-plane) and BullMQ jobs (worker). JSON logs include `trace_id` and `span_id` when OTEL spans are active (A13).

### External OTLP backend (A13)

Helm:

```bash
helm upgrade --install acp deploy/helm/acp \
  --set otel.enabled=true \
  --set otel.collector.enabled=false \
  --set otel.externalEndpoint=https://your-otlp-host:4318
```

### Bundled otel-collector (A12)

Kubernetes:

```bash
kubectl apply -f deploy/kubernetes/otel-collector.yaml
```

Helm:

```bash
helm upgrade --install acp deploy/helm/acp \
  --set otel.collector.enabled=true \
  --set otel.enabled=true
```

## Image release (A11–A13 + A22)

Prepared package version: **`0.2.0`**. Publishing still requires a human to push an annotated tag:

```powershell
git tag -a v0.2.0 -m "ACP v0.2.0"
git push origin v0.2.0
```

That triggers `.github/workflows/release-images.yml` to **push GHCR images**, **cosign-sign**, and generate **Syft SBOM** artifacts.

Prerequisites: GitHub remote exists, workflow permissions include `packages: write` and `id-token: write`.  
See [docs/A22_SHIP_CHECKLIST.md](docs/planning/A22_SHIP_CHECKLIST.md) and [CHANGELOG.md](CHANGELOG.md).

## Recommended next production steps

1. Create remote + merge `a2-operational-foundation` (A22 human checklist)
2. Host control-plane + worker as separate processes (systemd, Kubernetes, or PM2)
3. Externalize Redis (managed service)
4. Set all live secrets via vault/secret manager
5. Enable webhook signature verification (`ACP_GITHUB_WEBHOOK_SECRET`)
6. Monitor queue depth for `adapter-poll` and `run-task`
7. Tag `v0.2.0` and verify GHCR/cosign/SBOM artifacts
