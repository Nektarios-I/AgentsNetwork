# Environment Overview

This document provides a complete snapshot of the Agent Control Plane environment and its current state. Any new agent should read this first to understand what has been scaffolded, what still needs implementation, and how to proceed.

## Mission

Agent Control Plane is a long-lived orchestration project where:

- A **worker agent** (like Copilot) performs bounded development tasks.
- A **reviewer agent** evaluates the produced changes and evidence.
- An **orchestrator** decides whether to approve, reject, or request revision.
- **GitHub** is the shared execution and review surface.

See [AGENTS.md](AGENTS.md) and [.github/copilot-instructions.md](.github/copilot-instructions.md) for detailed operating rules.

## Current Setup Status

### ✅ Completed

- Root monorepo configuration (pnpm workspace, Turborepo, TypeScript base config).
- Dependency research and pinning (see [DEPENDENCIES.md](DEPENDENCIES.md)).
- `packages/contracts` with Zod schemas (Task schema stub).
- `apps/control-plane` scaffolding with Fastify HTTP server and health endpoints.
- `apps/worker` scaffolding with BullMQ queue consumer.
- Redis service configuration via `docker-compose.yml`.
- `.gitignore`, `.env.example`, and basic project metadata files.
- All TypeScript types verified and passing type checks.
- All dependencies installed and locked in `pnpm-lock.yaml`.

### 🚧 Stubbed/Incomplete

- Most contract schemas (Run, Evidence, Review, Agent, Policy, Event) — stubs only.
- Orchestrator, adapters, reviewer, GitHub integration — structure defined but no implementation.
- Config loading, persistence layer, observability — planned but not yet built.
- Tests, CI/CD workflows — not yet added.

## Quick Start

### 1. Prerequisites

- Node.js >=18 (v25.9.0 used during scaffold).
- pnpm >=8.6.0 (activated via Corepack).
- Docker and Docker Compose (for local Redis).

### 2. Activate pnpm (if not already active)

```powershell
corepack enable
corepack prepare pnpm@8.6.0 --activate
pnpm -v
```

### 3. Bootstrap workspace

```powershell
pnpm -w install
pnpm -w run smoke
```

Expected output: `smoke ok`

### 4. Start Redis (required for worker)

```powershell
docker-compose up -d redis
```

### 5. Run control-plane HTTP server (in one terminal)

```powershell
pnpm -w -F apps-control-plane run dev
```

Expected output: `[control-plane] listening on http://127.0.0.1:3000`

### 6. Run worker (in another terminal)

```powershell
pnpm -w -F apps-worker run dev
```

Expected output: `[worker] ready to process jobs from queue 'tasks'`

### 7. Verify health endpoint

```powershell
curl http://localhost:3000/health
```

Expected response:

```json
{ "status": "ok", "timestamp": "2026-05-03T..." }
```

## Dependency Pinning

All core dependencies have been researched and pinned for long-term stability:

| Package    | Version | Notes                            |
| ---------- | ------- | -------------------------------- |
| Node       | >=18    | System LTS recommended           |
| pnpm       | 8.6.0   | Stable workspace features        |
| Turborepo  | ^1.11.0 | Build pipeline caching           |
| TypeScript | ^5.6.0  | Modern TS 5.x                    |
| Zod        | ^4.4.2  | Schema-first validation          |
| BullMQ     | ^5.76.5 | Redis queue (production-ready)   |
| Fastify    | ^4.28.0 | HTTP framework for control-plane |
| ioredis    | ^5.4.0  | Redis client for worker          |

See [DEPENDENCIES.md](DEPENDENCIES.md) for rationale and constraints.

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

1. **Start Redis**: `docker-compose up -d redis`
2. **Terminal 1 (control-plane)**: `pnpm -w -F apps-control-plane run dev`
3. **Terminal 2 (worker)**: `pnpm -w -F apps-worker run dev`
4. **Test**: `curl http://localhost:3000/health`
5. **Iterate**: Edit source files; both apps watch and rebuild (see tsconfig watch support).

## What's Next

### Immediate priorities (per AGENTS.md and copilot-instructions.md):

1. **Expand contracts** — implement Run, Evidence, Review, Agent, Policy, and Event schemas.
2. **Implement orchestrator** — add lifecycle, state-machine, task-planner, review-gate logic.
3. **Add adapter-sdk** — define the interface and capability system for all agent adapters.
4. **Implement Copilot PR adapter** — first real adapter, used to test orchestrator and contracts.
5. **Add GitHub integration** — wrapper around GitHub API for issues, PRs, webhooks.
6. **Implement Perplexity reviewer** — reviewer agent integration.
7. **Add tests and CI/CD** — unit, integration, and end-to-end tests; GitHub Actions workflows.

### Notes for new agents:

- **Always read AGENTS.md and .github/copilot-instructions.md first** — they define working rules, contract boundaries, and validation expectations.
- **Contracts first** — design schemas in `packages/contracts` before implementing logic.
- **Small, reviewable changes** — prefer focused edits over large rewrites.
- **Validate explicitly** — never claim tests passed, linting succeeded, or builds worked unless you actually ran them and observed the output.
- **Document assumptions** — state what you believe is true and what remains uncertain.

## Local Run Results

Last verified (from setup):

- `node -v` → v25.9.0
- `pnpm -v` → 10.26.2
- `pnpm -w install` → ✅ succeeded
- `pnpm -w run smoke` → ✅ printed `smoke ok`

If you encounter issues, compare your Node/pnpm versions against these and share terminal output.

## Ports and Services

| Service       | Port | Env Var     | Notes                        |
| ------------- | ---- | ----------- | ---------------------------- |
| Redis         | 6379 | `REDIS_URL` | Local, via docker-compose    |
| control-plane | 3000 | `PORT`      | Fastify HTTP server          |
| worker        | N/A  | N/A         | Queue consumer, no HTTP port |

## Example: Queue a Job Manually (future)

Once both apps are running, you can queue a job:

```typescript
const queue = new Queue("tasks", { connection: redis });
await queue.add("example-job", { data: "hello world" });
```

The worker will pick it up, log it, and mark it complete. Detailed job enqueue/dequeue logic is implemented in `apps/worker/src/worker.ts`.

---

**Last updated**: May 3, 2026
**Environment state**: Scaffolded and verified (root config, basic apps, contracts stub, dependencies locked)
