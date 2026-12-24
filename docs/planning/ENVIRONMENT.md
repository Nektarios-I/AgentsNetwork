# Environment Overview

This document provides a complete snapshot of the Agent Control Plane environment and its current state. Any new agent should read this first to understand what has been scaffolded, what still needs implementation, and how to proceed.

## Mission

Agent Control Plane is a long-lived orchestration project where:

- A **worker agent** (like Copilot) performs bounded development tasks.
- A **reviewer agent** evaluates the produced changes and evidence.
- An **orchestrator** decides whether to approve, reject, or request revision.
- **GitHub** is the shared execution and review surface.

See [AGENTS.md](../../AGENTS.md) and [.github/copilot-instructions.md](../../.github/copilot-instructions.md) for detailed operating rules.

## Current Setup Status

**Last updated:** July 2026  
**Milestone:** A2 Operational Foundation — COMPLETE (pending human sign-off)  
**Branch:** `a2-operational-foundation`

### ✅ Completed (A1 + A2)

- **A1 vertical slice:** Task submit → BullMQ worker → Copilot stub adapter → evidence → orchestrator → Redis projection
- **Self-contained toolchain:** `node scripts/bootstrap.mjs` (no global pnpm/corepack required)
- **Dev stack:** `dev.mjs`, `dev-down.mjs`, `logs.mjs` with captured logs under `logs/`
- **Structured logging:** `@acp/observability` in control-plane + worker (`ACP_LOG_FORMAT`)
- **Task CLI:** `dev-cli.mjs` — submit, status, events, follow
- **E2E test:** `pnpm test:e2e` (isolated port 3099)
- **Startup config:** `resolveStartupConfiguration()` validates env + `ACP_CONFIG_PATH`
- **Windows + WSL:** Redis in WSL Ubuntu; apps on Windows via `127.0.0.1:6379`

### 🚧 Stubbed / Deferred (A3+)

- **Perplexity reviewer** — placeholder review in worker processor
- **Real GitHub/Copilot adapter** — stub adapter only
- **GitHub webhooks** — routes exist; full event processing not wired
- **Full YAML policy parsing** — config path validated; runtime policy mapping incomplete

### Legacy scaffold notes (pre-A1)

The items below were true at initial scaffold (May 2026) and are now superseded:

- ~~Most contract schemas stubs only~~ → A1 contracts implemented for task/run/evidence flow
- ~~Orchestrator/adapters not implemented~~ → orchestrator + stub adapter wired
- ~~Config loading not built~~ → `config-loader` + startup resolution added
- ~~Tests not added~~ → unit tests + e2e added

See [PROJECT_STATE_A1_COMPLETE.md](PROJECT_STATE_A1_COMPLETE.md) and [A2_CHECKLIST.md](A2_CHECKLIST.md).

## Quick Start

**Use [SETUP.md](../../SETUP.md) and [DEVELOPMENT.md](../../DEVELOPMENT.md) as the canonical guides.**

```powershell
# Bootstrap (once)
node scripts/bootstrap.mjs

# Start full stack
node scripts/dev.mjs

# Submit task (separate terminal)
node scripts/dev-cli.mjs task submit --objective "smoke test"

# Stop
node scripts/dev-down.mjs
```

### Prerequisites

- Node.js 24 or 25 (see `.node-version`)
- WSL Ubuntu with `redis-server` **or** Docker for Redis
- No global pnpm, corepack, or Docker required for app scripts

### Redis (Windows + WSL)

```powershell
wsl -e bash -lc "sudo service redis-server start"
```

Use `redis://127.0.0.1:6379` — not `localhost` (Windows IPv6 issue).

## Dependency Pinning

All core dependencies have been researched and pinned for long-term stability:

| Package    | Version | Notes                            |
| ---------- | ------- | -------------------------------- |
| Node       | >=18    | System LTS recommended           |
| pnpm       | 10.12.4 | Stable workspace + lockfile for CI/Docker |
| Turborepo  | ^1.11.0 | Build pipeline caching           |
| TypeScript | ^5.6.0  | Modern TS 5.x                    |
| Zod        | ^4.4.2  | Schema-first validation          |
| BullMQ     | ^5.76.5 | Redis queue (production-ready)   |
| Fastify    | ^4.28.0 | HTTP framework for control-plane |
| ioredis    | ^5.4.0  | Redis client for worker          |

See [DEPENDENCIES.md](../DEPENDENCIES.md) for rationale and constraints.

## File Structure Summary

```
agent-control-plane/
├─ apps/
│  ├─ control-plane/        (Fastify HTTP server)
│  │  ├─ src/
│  │  │  ├─ main.ts         (entry point)
│  │  │  └─ app.ts          (Fastify app factory, health routes)
│  │  ├─ package.json       (depends on fastify, @acp/contracts)
│  │  └─ tsconfig.json
│  │
│  └─ worker/               (BullMQ queue consumer)
│     ├─ src/
│     │  ├─ main.ts         (entry point)
│     │  └─ worker.ts       (BullMQ worker, queue events)
│     ├─ package.json       (depends on bullmq, ioredis, @acp/contracts)
│     └─ tsconfig.json
│
├─ packages/
│  ├─ contracts/            (Zod schemas, shared types)
│  │  ├─ src/
│  │  │  ├─ index.ts        (re-exports)
│  │  │  └─ task.schema.ts  (Task definition)
│  │  ├─ package.json       (exports @acp/contracts)
│  │  └─ tsconfig.json
│  │
│  └─ [stubs for: orchestrator, adapter-sdk, adapters, reviewer, etc.]
│
├─ config/                  (YAML configuration stubs)
├─ docs/                    (architecture.md stub)
├─ scripts/                 (planned: dev-up, dev-down, smoke-test)
├─ tests/                   (planned: integration, e2e tests)
├─ .github/                 (workflows, instructions, prompts)
├─ docker-compose.yml       (Redis service)
├─ package.json             (root workspace, scripts)
├─ pnpm-workspace.yaml      (workspace declaration)
├─ tsconfig.base.json       (base TypeScript config)
├─ SETUP.md                 (bootstrap instructions)
├─ DEPENDENCIES.md          (pinned versions and rationale)
├─ ENVIRONMENT.md           (this file)
└─ README.md                (project entry point)
```

## Contract-First Architecture

The codebase follows a **contracts-first approach**:

1. **Contracts package** (`packages/contracts`) defines all shared data shapes using Zod.
2. **Other packages** depend on contracts but never create new types outside contracts.
3. **External systems** (GitHub, Perplexity, agents) are normalized into internal contracts at boundaries.
4. **No provider leakage** — raw API responses don't flow into business logic.

All schemas live in `packages/contracts/src/*.schema.ts` and are exported via `index.ts`.

## Adding New Packages or Apps

To add a new package or app:

1. Create the folder under `packages/` or `apps/`.
2. Add a `package.json` with a scoped name (`@acp/package-name` for packages).
3. Add a `tsconfig.json` extending `../../tsconfig.base.json`.
4. Update `pnpm-workspace.yaml` if not already included (currently globs `packages/*` and `apps/*`).
5. Run `pnpm -w install` to link it.

Example:

```json
{
  "name": "@acp/new-package",
  "version": "0.0.0",
  "dependencies": {
    "@acp/contracts": "workspace:*",
    "zod": "^4.4.2"
  }
}
```

## Running TypeScript Checks

```powershell
pnpm -w run typecheck
```

This runs `tsc --noEmit` across all packages and apps, validating types without emitting.

## Development Workflow

See [DEVELOPMENT.md](../../DEVELOPMENT.md). Summary:

1. **Start stack:** `node scripts/dev.mjs`
2. **Submit task:** `node scripts/dev-cli.mjs task submit --objective "..."`
3. **Follow run:** `node scripts/dev-cli.mjs run follow <runId>`
4. **Tail logs:** `node scripts/logs.mjs --follow`
5. **Stop:** `node scripts/dev-down.mjs`

## What's Next

### A3 — Real integrations (after A2 sign-off)

1. Wire **Perplexity reviewer** (replace placeholder in worker)
2. Implement real **GitHub/Copilot PR adapter**
3. Process **GitHub webhooks** into run events
4. Dynamic adapter selection by `task.workerAdapterId`
5. Full YAML policy/agent config normalization

### Notes for new agents

- Read [AGENTS.md](../../AGENTS.md) and [.github/copilot-instructions.md](../../.github/copilot-instructions.md) first
- Contracts-first — shared shapes live in `packages/contracts`
- Validate explicitly — run `pnpm test`, `pnpm test:e2e`, `node scripts/bootstrap.mjs`
- Small, reviewable batches — A2 was delivered in sub-milestones A2.1–A2.6

## Local Run Results

Last verified (A2, July 2026):

- `node scripts/bootstrap.mjs` → install + typecheck + test pass
- `pnpm test` → 8 passed, 1 skipped
- `pnpm test:e2e` → 1 passed (~6s, requires Redis)
- `node scripts/dev.mjs` → health OK on :3000
- `dev-cli task submit` → full lifecycle to terminal state

## Ports and Services

| Service       | Port | Env Var     | Notes                        |
| ------------- | ---- | ----------- | ---------------------------- |
| Redis         | 6379 | `REDIS_URL` or `ACP_REDIS_URL` | Local, via Docker Compose |
| control-plane | 3000 | `PORT` or `ACP_HTTP_PORT`      | Fastify HTTP server       |
| worker        | N/A  | N/A         | Queue consumer, no HTTP port |

## Example: Queue a Job Manually (future)

Once both apps are running, you can queue a job:

```typescript
const queue = new Queue("tasks", { connection: redis });
await queue.add("example-job", { data: "hello world" });
```

The worker will pick it up, log it, and mark it complete. Detailed job enqueue/dequeue logic is implemented in `apps/worker/src/worker.ts`.

---

**Last updated**: July 2026  
**Environment state**: A2 operational foundation complete — local dev stack, CLI, logging, e2e, startup config
