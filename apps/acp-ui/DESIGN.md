# ACP UI — Architecture Design (Phase 1)

**Stack:** Fastify + static HTML + vanilla JS (see [RESEARCH.md](./RESEARCH.md))  
**Port:** `3080` (env `ACP_UI_PORT`)  
**Principle:** CLI Bridge — browser never bypasses existing scripts.

## System context

```
┌─────────────┐     HTTP      ┌──────────────────┐
│   Browser   │ ────────────► │  acp-ui server   │
│  (vanilla)  │ ◄──────────── │  localhost:3080  │
└─────────────┘   JSON/HTML   └────────┬─────────┘
                                         │ spawn (shell: false)
                                         ▼
                    ┌────────────────────────────────────────┐
                    │  node scripts/dev-cli.mjs ...          │
                    │  node scripts/dev-down.mjs             │
                    │  node scripts/dev-start-detached.mjs   │  (Phase 2)
                    │  node scripts/logs.mjs ...             │
                    │  node scripts/diagnose-startup.mjs ... │
                    └────────────────┬───────────────────────┘
                                     │
                                     ▼
                    ┌────────────────────────────────────────┐
                    │  Redis + control-plane + worker        │
                    │  (unchanged — apps/control-plane,      │
                    │   apps/worker, packages/*)             │
                    └────────────────────────────────────────┘
```

## Module layout

```
apps/acp-ui/
├── src/
│   ├── main.ts              # Fastify bootstrap, route registration
│   ├── cli-runner.ts        # spawn repo scripts → { command, stdout, stderr, exitCode }
│   ├── repo-root.ts         # resolve monorepo root from package location
│   ├── session.ts           # dynamic import scripts/dev-session.mjs helpers
│   ├── routes/
│   │   ├── stack.ts         # /api/stack/*
│   │   ├── tasks.ts         # /api/tasks/submit
│   │   ├── runs.ts          # /api/runs/*
│   │   ├── logs.ts          # /api/logs
│   │   └── config.ts        # /api/config/options
│   └── recent-runs.ts       # read/write apps/acp-ui/data/recent-runs.json
├── public/
│   ├── index.html           # redirect or stack landing
│   ├── stack.html
│   ├── task-new.html
│   ├── runs.html
│   ├── run-detail.html
│   ├── logs.html
│   ├── styles.css
│   └── app.js               # shared fetch helpers, nav, polling
├── data/
│   └── recent-runs.json     # gitignored UI bookkeeping
└── tests/
    └── cli-runner.test.ts
```

## CLI Bridge (`cli-runner.ts`)

Core contract:

```typescript
interface CliResult {
  command: string;       // full transparency string shown in UI
  stdout: string;
  stderr: string;
  exitCode: number | null;
}

function runRepoScript(
  scriptRelativePath: string,  // e.g. "scripts/dev-cli.mjs"
  args: string[],
  options?: { timeoutMs?: number }
): Promise<CliResult>;
```

Rules:

- `cwd` = repo root (from `repo-root.ts`)
- `spawn(process.execPath, [scriptPath, ...args], { shell: false, windowsHide: true })`
- Never throw on non-zero exit — return structured result; routes map to HTTP status
- For JSON commands (`task submit`, `run status`, `run events`): parse stdout in route layer; on parse failure return raw output in error payload

## Session access (`session.ts`)

Dynamic import of existing module (no duplication of PID/session logic):

```typescript
import { pathToFileURL } from "node:url";
const mod = await import(pathToFileURL(join(repoRoot, "scripts/dev-session.mjs")).href);
// readActiveSession, isProcessAlive, buildRuntimeEnv
```

Allowed: read-only use of session files and env builders.  
Not allowed: modifying session write paths or core script behavior.

## API routes

### `GET /api/stack/status`

Response:

```json
{
  "session": { "id", "startedAt", "httpHost", "httpPort", "processes": { "control-plane": { "pid", "alive" }, "worker": { "pid", "alive" } } } | null,
  "health": { "reachable": boolean, "status": "ok" | null, "url": string },
  "redis": { "reachable": boolean }
}
```

Sources:

- Session: `readActiveSession()` + `isProcessAlive` per process
- Health: `fetch(session.httpHost:httpPort/health)` with short timeout
- Redis: TCP connect to `127.0.0.1:6379` or parse `diagnose-startup.mjs` output (prefer TCP for speed)

### `POST /api/stack/start`

Spawns `node scripts/dev-start-detached.mjs` (Phase 2) **or** documents terminal fallback until script exists.

Response: `{ ok, message, command, cliResult }`

### `POST /api/stack/stop`

Spawns `node scripts/dev-down.mjs`.

### `POST /api/tasks/submit`

Body maps to dev-cli flags:

| Field | CLI flag | Default |
|-------|----------|---------|
| objective | `--objective` | required |
| adapter | `--adapter` | `copilot-pr` |
| policy | `--policy` | `default-review-policy` |
| owner | `--owner` | `local` |
| repo | `--repo` | `dev-sandbox` |
| name | `--name` | auto (omit flag) |
| reviewSimulation | `--review-simulation` | omit if empty |

Command:

```
node scripts/dev-cli.mjs task submit --objective "..." --adapter ... ...
```

On success (exit 0 + valid JSON): append to `recent-runs.json`:

```json
{ "runId", "taskId", "objective", "adapter", "policy", "submittedAt" }
```

### `GET /api/runs`

Returns `{ runs: RecentRun[] }` from local JSON (newest first).

### `GET /api/runs/:runId/status`

```
node scripts/dev-cli.mjs run status <runId>
```

Returns parsed run object + `{ command, terminal: boolean }` where terminal = state in `completed|failed|cancelled|escalated`.

### `GET /api/runs/:runId/events`

```
node scripts/dev-cli.mjs run events <runId>
```

### `GET /api/logs?service=&tail=`

```
node scripts/logs.mjs --tail <tail> --service <service>
```

Default: `service=all`, `tail=50`. Returns `{ lines, command, exitCode }`.

### `GET /api/config/options`

Server-side read (no CLI):

- **adapters:** fixed list from milestone spec (matches `config/app.config.yaml` enabled list)
- **policies:** `readdir config/policies/*.yaml` → strip `.yaml`

## UI-only state

**File:** `apps/acp-ui/data/recent-runs.json`

- Append-only on successful task submit
- Max ~100 entries (trim oldest in implementation)
- Gitignored — personal local history
- Does not affect ACP; CLI has no list-runs command

## Stack lifecycle

### Start (from UI)

`dev.mjs` blocks on Ctrl+C — unsuitable for ui-server thread.

**Preferred:** `scripts/dev-start-detached.mjs`:

1. `stopExistingSession()` pattern from `dev.mjs` (spawn dev-down if needed)
2. `runNodeScript("dev-up.mjs")`
3. Same `startManagedApp` for control-plane + worker
4. `writeActiveSession`
5. Wait for health OK (45s timeout)
6. Print summary to stdout, **exit 0** (no signal handlers, no infinite wait)

Must not alter `dev.mjs` — copy startup sequence only.

### Stop

Always `node scripts/dev-down.mjs` — uses session PIDs + `taskkill /T /F` on Windows.

### Status display (Stack screen)

Show in order:

1. Stack up/down summary (any process alive + health ok)
2. Session ID + path
3. PIDs (control-plane, worker) + alive/dead
4. Redis reachable
5. Control-plane health URL + status

Primary actions: **Start stack** | **Stop stack** (large buttons)

## Screens (v1 only)

| # | Screen | File | Primary action |
|---|--------|------|----------------|
| 1 | Stack | `stack.html` | Start / Stop |
| 2 | New Task | `task-new.html` | Submit task |
| 3 | Runs | `runs.html` | Open run detail |
| 4 | Run Detail | `run-detail.html` | Poll status (2s) |
| 5 | Logs | `logs.html` | Tail logs |

**Navigation:** persistent breadcrumb — `Stack | New Task | Runs | Logs` in `app.js`.

**Flow after submit:** redirect to `run-detail.html?runId=...`, start polling until terminal state.

### Run Detail behavior

- Poll `GET /api/runs/:runId/status` every 2000ms
- Stop polling when `terminal === true`
- Show state prominently; monospace for IDs and JSON body
- Buttons: **Load events** → `GET /api/runs/:runId/events`, display JSON
- Link: **View logs** → `logs.html`

### New Task form

Dropdowns populated from `GET /api/config/options`.

If stack down when submitting: show inline error + link to Stack (dev-cli already errors with "start stack" message — surface that).

## Error handling

Every API response includes on failure:

```json
{
  "ok": false,
  "error": "human message",
  "command": "node scripts/...",
  "cliResult": { "stdout", "stderr", "exitCode" }
}
```

Frontend: collapsible **Command output** panel with stdout/stderr on failure.

ui-server must never crash on CLI non-zero exit.

If control-plane unreachable on task submit: **"Start stack first"** with link to Stack.

## UX principles (Phase 3 reference)

- Utilitarian CSS: system fonts, simple borders, no animations
- One primary action per screen
- Show stack state before encouraging task submit
- No modals, toasts, or auth
- Monospace for IDs / JSON / log lines

## Explicit non-goals

- No modification to `apps/control-plane`, `apps/worker`, core scripts behavior
- No browser → control-plane direct POST `/tasks`
- No Redis/ioredis in ui-server
- No React/Vite/component framework
- No coupling ui-server startup to stack startup

## Validation plan (Phase 4)

1. CLI still works without UI (manual)
2. `pnpm -F acp-ui test`
3. Full repo tests unchanged
4. Manual UI smoke: start → submit → poll → logs → stop

## Implementation order (Phase 2)

1. ✅ Scaffold + `cli-runner` + tests
2. API routes (mock cli-runner in route tests)
3. `dev-start-detached.mjs` glue script
4. Static pages + `app.js`
5. `recent-runs.ts` + wire task submit
6. README + manual smoke
