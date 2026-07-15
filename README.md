# Agent Control Plane

Monorepo for orchestrating bounded development tasks between worker agents (Copilot PR stub) and reviewer agents, with a contracts-first architecture and review-gated execution.

## Quick Start (Windows + WSL)

```powershell
# 1. Bootstrap (once)
node scripts/bootstrap.mjs

# 2. Start full stack (Redis + control-plane + worker)
node scripts/dev.mjs

# 3. Submit a task (separate terminal)
node scripts/dev-cli.mjs task submit --objective "smoke test"
node scripts/dev-cli.mjs run follow <runId>

# 4. Stop stack
node scripts/dev-down.mjs
```

No global `pnpm`, `corepack`, or Docker required. Redis runs in WSL; Node apps run on Windows.

See **[SETUP.md](SETUP.md)** for full procedures and **[DEVELOPMENT.md](DEVELOPMENT.md)** for day-to-day workflow.

## Project Status

**Milestone A1 — COMPLETE:** Vertical slice (task → adapter stub → evidence → orchestrator → Redis projection)

**Milestone A2 — COMPLETE:** Operational local development foundation

**Milestone A3 — COMPLETE:** Real integrations with stub/live auto-switching (secrets are human-only)

| A3 deliverable | What you get |
|----------------|--------------|
| Integration modes | Auto `stub`/`live` from env vars |
| Perplexity reviewer | Live API or stub fallback |
| GitHub adapter | Live issue dispatch or stub |
| Webhooks | Ingest + projection updates |
| Policy YAML | Loaded from `config/policies/` |

**Next:** A16+ — async scaffold CLI, multi-check aggregation, UI integration.

| A15 deliverable | What you get |
|----------------|--------------|
| Scaffold live CLI | `ACP_*_CLI_COMMAND` env vars |
| Check gate | Policy blocks failed/missing GitHub checks |

| A14 deliverable | What you get |
|----------------|--------------|
| Run history | `GET /runs` + `dev-cli run list` |
| CI metadata | `githubCheckRun` on GitHub `check_run` webhooks |

| A13 deliverable | What you get |
|----------------|--------------|
| Log correlation | `trace_id` / `span_id` in structured logs |
| External OTLP | Helm `otel.externalEndpoint` |
| SBOM | Syft artifacts on `v*` release |

| A12 deliverable | What you get |
|----------------|--------------|
| OTLP metrics | Counters exported alongside Prometheus scrape |
| OTEL collector | K8s + Helm bundled collector manifests |
| Cosign | Keyless signing on GHCR release tags |

| A11 deliverable | What you get |
|----------------|--------------|
| OTEL tracing | Opt-in `ACP_OTEL_ENABLED` + OTLP HTTP export |
| External Redis | Helm `redis.externalUrl` for managed Redis |
| GHCR release | `release-images.yml` on `v*` tags |

| A10 deliverable | What you get |
|----------------|--------------|
| Container images | Multi-target `Dockerfile` + `build-images.mjs` |
| Compose full stack | `docker compose --profile full up` |
| Helm chart | `deploy/helm/acp/` with optional ServiceMonitor |
| Kustomize | `kubectl apply -k deploy/kubernetes/` |

| A9 deliverable | What you get |
|----------------|--------------|
| Prometheus | `/metrics` on control-plane + optional worker port |
| Kubernetes | `deploy/kubernetes/` manifests |
| Cursor webhook | `POST /webhooks/cursor` fast-path completion |
| OTEL profile | `docker compose --profile observability` |

## Common Commands

| Command | Purpose |
|---------|---------|
| `node scripts/bootstrap.mjs` | Install deps, typecheck, test, preflight |
| `node scripts/dev.mjs` | Start Redis + apps with log capture |
| `node scripts/dev-cli.mjs task submit` | Queue a task |
| `node scripts/logs.mjs --follow` | Tail service logs |
| `pnpm test` | Unit + integration tests |
| `pnpm test:e2e` | End-to-end stack test (port 3099) |
| `node scripts/diagnose-startup.mjs -- --phase ready` | Check Redis + ports |

## Architecture Principles

- **Contracts-first:** Shared shapes in `packages/contracts` (Zod)
- **Adapter-driven workers:** `packages/adapter-*` behind `adapter-sdk`
- **Review-gated:** Orchestrator enforces review before completion
- **Self-contained:** Project-local toolchain, `.env`, WSL Redis layer

## Key Docs

- **[SETUP.md](SETUP.md)** — Bootstrap, dev stack, troubleshooting
- **[DEVELOPMENT.md](DEVELOPMENT.md)** — Logging, testing, scripts reference
- **[AGENTS.md](AGENTS.md)** — Agent operating rules
- **[PROJECT_STATE_A1_COMPLETE.md](PROJECT_STATE_A1_COMPLETE.md)** — A1 delivery record
- **[A2_CHECKLIST.md](A2_CHECKLIST.md)** — A2 sub-milestone checklist
- **[PROJECT_STATE_A3_COMPLETE.md](PROJECT_STATE_A3_COMPLETE.md)** — A3 delivery record
- **[HUMAN_ACTIONS.md](HUMAN_ACTIONS.md)** — Actions only you can do (secrets, GitHub, sign-off)

---

**Last updated:** July 2026  
**Branch:** `a2-operational-foundation`
