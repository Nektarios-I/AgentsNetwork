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

## CI

GitHub Actions runs `bootstrap` + Redis-backed e2e. See `.github/workflows/ci.yml`.

## Recommended next production steps

1. Host control-plane + worker as separate processes (systemd, Kubernetes, or PM2)
2. Externalize Redis (managed service)
3. Set all live secrets via vault/secret manager
4. Enable webhook signature verification (`ACP_GITHUB_WEBHOOK_SECRET`)
5. Monitor queue depth for `adapter-poll` and `run-task`
