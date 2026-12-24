Pinned dependency choices and rationale

Selected versions (chosen for long-term stability and broad compatibility):

- Node: use system Node >=18 (recommend using latest Active LTS available locally).
- pnpm: 10.12.4 — modern pnpm with stable workspace features and committed lockfile for CI/Docker.
- Turborepo (`turbo`): ^1.11.0 — stable Turborepo release for pipeline caching.
- TypeScript: ^5.6.0 — stable TypeScript 5.x for good IDE support and performance.
- Zod: ^4.4.2 — Zod 4.x is current major and used for schema-first contracts.
- BullMQ: ^5.76.5 — production-ready Redis-backed queue with active maintenance.
- Fastify: follow latest Fastify v4+ (note: we will default to Fastify later; currently only a note)

Notes:

- `Node` engine is set to `>=18` to be permissive across developer machines; prefer running the current LTS on each machine (use `nvm` or `corepack` as needed).
- `pnpm` should be activated via `corepack` (see `SETUP.md`).
- These versions were chosen after checking upstream docs and release notes for each project. If you prefer a stricter lock, we can pin exact patch versions and add a root `pnpm-lock.yaml` produced by `pnpm -w install`.
