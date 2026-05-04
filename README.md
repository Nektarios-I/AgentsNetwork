# Agent Control Plane

Monorepo for orchestrating bounded development tasks between worker agents (like Copilot) and reviewer agents, with a focus on correctness, consistency, and contract-driven architecture.

## Quick Start

See **[ENVIRONMENT.md](ENVIRONMENT.md)** for a complete environment overview.

See **[SETUP.md](SETUP.md)** for bootstrap and testing instructions.

## Project Status

**Base environment is scaffolded and verified:**

- ✅ Root monorepo infrastructure (pnpm, Turborepo, TypeScript)
- ✅ Core packages stubbed (`contracts`, infrastructure stubs)
- ✅ HTTP server app scaffolded (Fastify, health endpoint)
- ✅ Queue worker app scaffolded (BullMQ, Redis)
- ✅ All dependencies pinned and installed
- ✅ TypeScript types validated

**Next focus:** Implement contract schemas (Run, Evidence, Review, Agent, Policy, Event) and orchestrator logic.

## Key Files for New Agents

- **[ENVIRONMENT.md](ENVIRONMENT.md)** — Complete snapshot of what's been built and how to proceed
- **[AGENTS.md](AGENTS.md)** — Operating rules and contract discipline
- **[DEPENDENCIES.md](DEPENDENCIES.md)** — Pinned versions and why they were chosen
- **[.github/copilot-instructions.md](.github/copilot-instructions.md)** — Repository-wide coding expectations

## Architecture Principles

- **Contracts-first:** All shared data shapes live in `packages/contracts` (Zod schemas)
- **Minimal abstractions:** Reuse existing types; don't duplicate
- **Explicit validation:** Schema-driven, no silent failures
- **Provider agnostic:** GitHub, Perplexity, agents are adapted via thin boundary layers

## Running Locally

```powershell
# Install dependencies
pnpm install

# Verify setup
pnpm -w run typecheck
pnpm -w run smoke

# Start Redis
docker-compose up -d redis

# Terminal 1: HTTP server
pnpm -F apps-control-plane run dev

# Terminal 2: Queue worker
pnpm -F apps-worker run dev

# Terminal 3: Test
curl http://localhost:3000/health
```

## For New Agents

1. Read **[ENVIRONMENT.md](ENVIRONMENT.md)** first
2. Follow **[AGENTS.md](AGENTS.md)** working style
3. Extend **`packages/contracts`** before implementing logic
4. Keep changes small and reviewable
5. Validate explicitly (don't claim tests passed unless you ran them)

---

**Last updated:** May 3, 2026
**Status:** Base environment scaffolded and verified. Ready for contract and orchestrator implementation.
