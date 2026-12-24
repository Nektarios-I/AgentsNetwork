# Agent Control Plane

Monorepo for orchestrating bounded development tasks between worker agents and reviewer agents, with a contracts-first architecture and review-gated execution.

## Quick Start (Windows + WSL)

```powershell
# 1. Bootstrap (once)
node scripts/bootstrap.mjs

# 2. Start full stack (Redis + control-plane + worker)
node scripts/dev.mjs

# 3. Submit a task (separate terminal)
node scripts/dev-cli.mjs task submit --objective "smoke test" --policy local-dev-policy
node scripts/dev-cli.mjs run follow <runId>

# 4. Stop stack
node scripts/dev-down.mjs
```

**Optional — Web UI** (personal control panel; CLI remains the source of truth):

```powershell
pnpm -F acp-ui dev
# → http://127.0.0.1:3080/stack.html
```

See **[UI_PLANNING.md](docs/planning/UI_PLANNING.md)** and **[apps/acp-ui/README.md](apps/acp-ui/README.md)**.

No global `pnpm`, `corepack`, or Docker required. Redis runs in WSL; Node apps run on Windows.

See **[SETUP.md](SETUP.md)** for full procedures and **[DEVELOPMENT.md](DEVELOPMENT.md)** for day-to-day workflow.

## Project Status

**Branch:** `a2-operational-foundation`  
**Package version:** `0.2.0` (release tag `v0.2.0` is human-pushed — see [docs/A22_SHIP_CHECKLIST.md](docs/planning/A22_SHIP_CHECKLIST.md))

| Milestone | Status |
|-----------|--------|
| **A1–A8** | Complete — vertical slice through async adapter polling |
| **A9–A13** | Complete — metrics, containers/Helm, OTEL, cosign, SBOM |
| **A14–A18** | Complete — run history, scaffold live CLI, logs, check gates |
| **A19–A21** | Complete — webhook dedup/replay + retention |
| **A22** | Complete — ship readiness docs, changelog, release gate prep |
| **UI** | Optional personal control panel (`apps/acp-ui`); separate track from core |

**Next (human):** create GitHub `origin`, push branch, open PR, optionally tag `v0.2.0`.  
**Next (core product, A23+):** operator test hardening, live smoke with secrets, or per-repo check policy if multi-repo ops require it.

### Highlights by era

| Era | What you get |
|-----|--------------|
| A3 | Stub/live GitHub, Perplexity, webhooks, policy YAML |
| A7–A8 | Cursor SDK adapter, async poll, cloud PR option |
| A9–A13 | Prometheus/OTEL, K8s/Helm/images, GHCR release + SBOM |
| A14–A18 | `GET /runs`, log tail/offsets, `requiredGitHubChecks` |
| A19–A21 | Delivery dedup/replay + retention TTL/index prune |
| A22 | Version `0.2.0`, changelog, handoff + ship checklist |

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
| `pnpm -F acp-ui dev` | Personal control panel (port 3080) |

## Architecture Principles

- **Contracts-first:** Shared shapes in `packages/contracts` (Zod)
- **Adapter-driven workers:** `packages/adapter-*` behind `adapter-sdk`
- **Review-gated:** Orchestrator enforces review before completion
- **Self-contained:** Project-local toolchain, `.env`, WSL Redis layer

## Key Docs

- **[SETUP.md](SETUP.md)** — Bootstrap, dev stack, troubleshooting
- **[DEVELOPMENT.md](DEVELOPMENT.md)** — Logging, testing, scripts reference
- **[DEPLOYMENT.md](DEPLOYMENT.md)** — Containers, Helm, release images
- **[AGENTS.md](AGENTS.md)** — Agent operating rules
- **[PROJECT_HANDOFF_A21.md](docs/planning/PROJECT_HANDOFF_A21.md)** — Post-A21 handoff for new threads
- **[A22_PLANNING.md](docs/planning/A22_PLANNING.md)** — Ship readiness milestone
- **[docs/A22_SHIP_CHECKLIST.md](docs/planning/A22_SHIP_CHECKLIST.md)** — Human remote / PR / tag steps
- **[CHANGELOG.md](CHANGELOG.md)** — Release notes
- **[HUMAN_ACTIONS.md](HUMAN_ACTIONS.md)** — Secrets, GitHub accounts, push/tag
- **[UI_PLANNING.md](docs/planning/UI_PLANNING.md)** — Personal control panel (acp-ui)

---

**Last updated:** July 2026  
**Branch:** `a2-operational-foundation`
