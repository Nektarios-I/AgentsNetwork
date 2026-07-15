# ACP UI — Stack Research (Phase 0)

**Date:** July 2026  
**Goal:** Choose the smallest stack that reliably bridges a browser to existing CLI scripts on Windows 10, without modifying control-plane/worker/core scripts.

## Requirements recap

| Requirement | Implication |
|-------------|-------------|
| Spawn Node child processes on Windows | `child_process.spawn`, `shell: false`, `windowsHide: true`, `process.execPath` for scripts |
| Parse JSON stdout from dev-cli | Server-side string capture + `JSON.parse` with error surfacing |
| Read active dev session | Read `logs/current.json` → `logs/dev-<id>/session.json` (same as `dev-session.mjs`) |
| Tail log files | Spawn `node scripts/logs.mjs --tail N --service X` |
| Minimal dependencies | Personal tool; avoid frontend build pipelines |
| Fits monorepo | `apps/acp-ui` workspace package, `pnpm -F acp-ui` |
| CLI remains source of truth | UI server only spawns existing scripts; no Redis, no direct `/tasks` from browser |

## Options evaluated

### A) Fastify + static HTML + vanilla JS

**Shape:** Single Node process (`acp-ui` on port 3080) serves `public/*.html` + JSON API routes. API routes call `cli-runner.ts` which spawns repo scripts.

| Pros | Cons |
|------|------|
| Fastify already used in `apps/control-plane` — familiar, proven in repo | No hot-reload for frontend (refresh browser; acceptable for personal tool) |
| Zero frontend build step — edit HTML/JS, refresh | Manual DOM updates (fine for 4–5 screens) |
| `spawn` stays in same process as API — simple error handling | |
| `@fastify/static` is one small dependency | |
| Matches repo pattern: `node --experimental-strip-types src/main.ts` | |
| Windows spawn story is native Node — no bundler path quirks | |

**Windows spawn:** Identical to `dev.mjs` / `dev-cli.mjs` patterns already working in this repo:

```javascript
spawn(process.execPath, [join(repoRoot, "scripts/dev-cli.mjs"), "task", "submit", ...], {
  cwd: repoRoot,
  shell: false,
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe"]
});
```

### B) Vite + vanilla TypeScript (no React)

**Shape:** Vite dev server for frontend + separate API server (or Vite proxy).

| Pros | Cons |
|------|------|
| TS in browser with HMR | **Two processes** (Vite + API) or proxy config — more moving parts |
| Nice DX for frontend TS | Production build step not needed for personal tool but adds config anyway |
| | Vite dev port vs ACP_UI_PORT coordination |
| | Spawn logic still needs a Node backend — Vite doesn't replace it |

**Verdict:** Adds a dev/build toolchain without solving the hard problem (CLI spawning). The UI is 4–5 form-heavy pages; HMR is nice-to-have, not required.

### C) Vite + Preact

Same as B, plus:

| Pros | Cons |
|------|------|
| Component model for reactive run polling | Preact + Vite + API server = 3 layers for ~5 screens |
| Small bundle vs React | Polling every 2s is trivial in vanilla JS (`setInterval` + `fetch`) |
| | Violates "no React-like framework" spirit of milestone constraints |
| | More files, more abstraction for a personal utilitarian UI |

**Verdict:** Over-engineered for stated UX goals ("not pretty", "function over form").

### D) Electron / Tauri

**Shape:** Desktop shell wrapping web UI + Node backend.

| Pros | Cons |
|------|------|
| Native window, tray icons | Massive dependency / toolchain (especially Tauri + Rust) |
| Could bundle spawn logic | User already runs stack in terminal; browser tab is sufficient |
| | Duplicates what localhost Fastify already provides |
| | Windows code-signing, updates, packaging — out of scope |

**Verdict:** Overkill. Milestone explicitly targets a local web UI at `127.0.0.1:3080`, not a packaged desktop app.

## HTMX consideration

HTMX (with option A) could reduce vanilla JS for form POST → HTML fragment swaps. For v1 with ~5 screens and JSON APIs, raw `fetch` + DOM updates is simpler than adding HTMX CDN dependency and mixed response formats (HTML fragments vs JSON). Revisit if screen count grows.

## Session / stack lifecycle research

From `scripts/dev.mjs`:

1. Calls `dev-up.mjs` (Redis + diagnose)
2. Starts control-plane + worker as **detached** pnpm processes with logs under `logs/dev-<sessionId>/`
3. Writes `logs/current.json` pointer + `session.json`
4. **Blocks forever** until Ctrl+C, then runs `dev-down.mjs`

**UI implication:** Starting stack from UI cannot use `dev.mjs` directly in foreground — it would block the ui-server. Options:

| Approach | Notes |
|----------|-------|
| Spawn `dev.mjs` detached (`detached: true`, `stdio: 'ignore'`, `unref()`) | Works but orphan process; no clean parent lifecycle |
| **New `scripts/dev-start-detached.mjs`** (preferred) | Copies startup from `dev.mjs`, exits after health OK; stop still via `dev-down.mjs` |
| Tell user to start stack in terminal | Safest fallback; UI Stack screen shows status only |

Recommendation: add thin `dev-start-detached.mjs` in Phase 2 implementation (does not modify `dev.mjs` behavior).

Stack **stop** always: `node scripts/dev-down.mjs` (reads session PIDs, taskkill on Windows).

Stack **status**:

- Read session via same JSON files as `readActiveSession()` in `dev-session.mjs`
- Check PIDs with `isProcessAlive`
- Optional: `fetch(http://127.0.0.1:3000/health)` or spawn `diagnose-startup.mjs --phase ready` for Redis

## Port choice

- Control-plane: `3000` (default)
- E2E: `3099`
- **ACP UI: `3080`** via `ACP_UI_PORT` — avoids conflicts, easy to remember

## Dependency budget (recommended stack)

| Package | Purpose |
|---------|---------|
| `fastify` | HTTP server (already in monorepo via control-plane) |
| `@fastify/static` | Serve `public/` |
| (dev) `typescript`, `@types/node` | Typecheck — inherited from workspace |

No Redis client, no React, no Vite, no auth libraries.

## Recommendation

**Choose A: Fastify + static HTML + vanilla JS**, with a `cli-runner.ts` module as the sole integration point to repo scripts.

### Rationale

1. **Fewest moving parts:** one Node process, no bundler, no second dev server.
2. **Best Windows spawn story:** identical to existing working scripts; no Electron/shell edge cases.
3. **Easiest maintenance:** HTML forms + `fetch('/api/...')` are debuggable in browser DevTools.
4. **Monorepo fit:** mirrors `apps/control-plane` dev invocation pattern.
5. **Constraint alignment:** API layer is a thin spawn wrapper — cannot drift from CLI behavior.

### Rejected stacks

| Stack | Reason |
|-------|--------|
| B (Vite + vanilla TS) | Extra toolchain + dual-server for no meaningful gain |
| C (Vite + Preact) | Framework weight unjustified for 5 screens |
| D (Electron/Tauri) | Desktop packaging overkill for personal localhost tool |

## Open questions (non-blocking)

1. **`dev-start-detached.mjs`:** Implement in Phase 2 when Stack start button is built; until then document terminal fallback.
2. **Import `dev-session.mjs` from TS:** Dynamic `import()` of existing `.mjs` from ui-server avoids duplicating session read logic (allowed — reads same files, no behavior change).
3. **recent-runs.json location:** `apps/acp-ui/data/recent-runs.json` (gitignored) — UI bookkeeping only.

## Next step

Proceed to Phase 1 (`DESIGN.md`) and scaffold `apps/acp-ui` with `cli-runner.ts` + minimal Fastify stub verified by unit tests.
