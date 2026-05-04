# Setup and Smoke Tests

## Prerequisites

1. Ensure Node.js LTS (recommended v20+) is installed.
2. Enable Corepack (bundled with Node) to activate pnpm if needed:

```powershell
corepack enable
corepack prepare pnpm@8.6.0 --activate
pnpm -v
```

## Bootstrap Workspace

```powershell
pnpm install
pnpm -w run smoke
pnpm -w run typecheck
```

## Verify Installation

Expected outputs:

- `pnpm -w run smoke` → `smoke ok`
- `pnpm -w run typecheck` → `Tasks: 3 successful, 3 total`

## Local Run Results

**Last verified (May 3, 2026):**

- `node -v` → v25.9.0
- `pnpm -v` → 10.26.2
- `pnpm install` → ✅ completed, 71 packages installed
- `pnpm -w run smoke` → ✅ `smoke ok`
- `pnpm -w run typecheck` → ✅ all 3 packages passed

## What's Been Scaffolded

- ✅ Root monorepo config (pnpm workspace, Turborepo, TypeScript base)
- ✅ `packages/contracts` — Zod schemas and shared types
- ✅ `apps/control-plane` — Fastify HTTP server with health endpoint
- ✅ `apps/worker` — BullMQ queue consumer with graceful shutdown
- ✅ `docker-compose.yml` — Redis service for local development
- ✅ All dependencies pinned and verified (see `DEPENDENCIES.md`)
- ✅ TypeScript configuration fixed and validated
- ✅ Type definitions added (@types/node)

## Next Steps

1. **Start Redis** (required for worker testing):

   ```powershell
   docker-compose up -d redis
   ```

2. **Run control-plane HTTP server** (Terminal 1):

   ```powershell
   pnpm -F apps-control-plane run dev
   ```

3. **Run worker** (Terminal 2):

   ```powershell
   pnpm -F apps-worker run dev
   ```

4. **Test health endpoint**:
   ```powershell
   curl http://localhost:3000/health
   ```

Expected: `{"status":"ok","timestamp":"..."}`

## Documentation

- **[ENVIRONMENT.md](ENVIRONMENT.md)** — Complete environment overview for new agents
- **[DEPENDENCIES.md](DEPENDENCIES.md)** — Pinned versions and rationale
- **[AGENTS.md](AGENTS.md)** — Operating rules and contract discipline
- **[.github/copilot-instructions.md](.github/copilot-instructions.md)** — Repository coding expectations

## Troubleshooting

If `pnpm install` fails:

1. Delete `pnpm-lock.yaml`
2. Delete `node_modules` (if access errors, close any running processes)
3. Run `pnpm install` again

If typecheck fails:

1. Ensure `@types/node` is installed: `pnpm install @types/node --save-dev`
2. Check `tsconfig.base.json` has `"types": ["node"]`
3. Run `pnpm -w run typecheck` again
