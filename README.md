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

| A2 deliverable | What you get |
|----------------|--------------|
| Self-contained toolchain | Project-local pnpm via `node scripts/bootstrap.mjs` |
| Dev stack scripts | `dev.mjs`, `dev-down.mjs`, `logs.mjs` |
| Structured logging | `@acp/observability` in control-plane + worker |
| Task CLI | `dev-cli.mjs` — submit, status, events, follow |
| E2E test | `pnpm test:e2e` — full HTTP → queue → worker cycle |
| Config at startup | `resolveStartupConfiguration()` loads env + config path |

**Next milestone — A3:** Real GitHub/Copilot adapter, Perplexity reviewer wiring, webhook processing. See [A3_PLANNING.md](A3_PLANNING.md) and [HUMAN_ACTIONS.md](HUMAN_ACTIONS.md).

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
- **[A3_PLANNING.md](A3_PLANNING.md)** — A3 integration plan
- **[HUMAN_ACTIONS.md](HUMAN_ACTIONS.md)** — Actions only you can do (secrets, GitHub, sign-off)

---

**Last updated:** July 2026  
**Branch:** `a2-operational-foundation`
