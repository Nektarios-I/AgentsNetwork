# Agent Control Plane — Handoff Report (A21)

**Repo:** local `AgentsNetwork`  
**Date:** 2026-07-20  
**Branch:** `a2-operational-foundation`  
**Latest product commit before A22:** `29fe197` (A21)  
**Package version after A22:** `0.2.0` (tag not pushed until human release)

Use this file as context for a **new thread**. Prefer live repo state over older `PROJECT_STATE_HANDOFF_ENV.md` (May 2026 scaffold snapshot).

---

## 1. What this project is

**Agent Control Plane (ACP)** is a contracts-first monorepo for **agent-supervised development**:

- A **worker** runs bounded tasks via pluggable **adapters**
- A **reviewer** (Perplexity) evaluates evidence
- An **orchestrator** decides: approve, remediate, escalate, or cancel
- **GitHub** is the shared execution/review surface (issues, PRs, checks, webhooks)
- State is durable in **Redis** (run projections, queues, webhook envelopes)

CLI + HTTP API are the core interface. Optional personal UI: `apps/acp-ui` (CLI bridge only).

---

## 2. Architecture

```
Human / CLI / UI
       │
       ▼
control-plane (Fastify, port ~3000)
  POST /tasks          → enqueue run-task
  GET  /runs, /events, /logs
  POST /webhooks/github, /webhooks/cursor
       │
       ▼
Redis + BullMQ
  run-task, review-task, remediation, adapter-poll, sync-events
       │
       ▼
worker
  adapter → evidence → reviewer → orchestrator (+ policy gates)
```

| Area | Location |
|------|----------|
| Schemas | `packages/contracts` |
| Config / policy YAML | `packages/config-loader`, `config/policies/` |
| Adapters | `packages/adapter-*` via `adapter-sdk` |
| GitHub | `packages/github-integration` |
| Persistence | `packages/persistence` |
| Orchestrator / gates | `packages/orchestrator` |
| Deploy | `deploy/`, `Dockerfile`, `.github/workflows/release-images.yml` |

Read **`AGENTS.md`** before changing code.

---

## 3. Milestones A1 → A21 (on this branch)

| Range | What |
|-------|------|
| A1–A8 | Vertical slice → local ops → stub/live integrations → remediation → GitHub App auth → Cursor adapter → async poll |
| A9–A13 | Metrics, K8s/Helm/images, OTEL, cosign, SBOM |
| A14–A18 | Run history, scaffold live CLI, async logs, check rollup, required-check allowlist |
| A19–A21 | GitHub/Cursor webhook dedup + replay + retention |

Planning docs: `A2_PLANNING.md` … `A21_PLANNING.md`. A22 ship gate: `A22_PLANNING.md`.

---

## 4. How to run (stub / default)

```powershell
node scripts/bootstrap.mjs
node scripts/dev.mjs

node scripts/dev-cli.mjs task submit --objective "smoke test" --policy local-dev-policy
node scripts/dev-cli.mjs run follow <runId>
node scripts/dev-cli.mjs run list
node scripts/dev-cli.mjs webhook list --source github

node scripts/dev-down.mjs
pnpm test
pnpm test:e2e
```

E2E uses port **3099**.

---

## 5. Adapters & live modes

| Adapter | Live requires |
|---------|---------------|
| `copilot-pr` | `ACP_GITHUB_TOKEN` or GitHub App env trio |
| `cursor-agent` | `ACP_CURSOR_API_KEY` |
| scaffold CLIs | `ACP_*_CLI_COMMAND` + workspace root |

Secrets: `HUMAN_ACTIONS.md`, `docs/A3_ENV_SETUP.md`, `docs/A7_CURSOR_AGENT_SETUP.md`.

---

## 6. What was NOT done as of A21

1. **No git remote** — branch local-only until human creates/pushes origin  
2. **No PR to main/master**  
3. **No `v0.2.0` tag** — release workflow exists but unproven on GitHub  
4. README previously lagged (“Next: A16+”) — fixed in A22  
5. Per-repo required-check maps (policy is profile-based today)  
6. GitHub App multi-installation webhook routing  
7. Multi-tenant / auth  
8. UI delivery inspector (separate UI track; may be uncommitted locally)

---

## 7. Thread split

| Thread | Scope |
|--------|--------|
| Core | control-plane, worker, packages, scripts, deploy, tests — **not** `apps/acp-ui` |
| UI | `apps/acp-ui` CLI bridge only; no core contract changes for UI convenience |

---

## 8. Suggested next prompts

**After A22 (ship docs ready):** human creates remote, pushes, opens PR, optionally tags `v0.2.0` — see `docs/A22_SHIP_CHECKLIST.md`.

**Next core product (A23+ candidates):** operator test hardening, or live smoke with secrets, or per-repo required checks if multi-repo ops are required.
