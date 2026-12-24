# Milestone A3 Planning: Real Integrations

**Date:** 2026-07-14  
**Status:** COMPLETE (2026-07-14)  
**Prerequisite:** [PROJECT_STATE_A2_COMPLETE.md](PROJECT_STATE_A2_COMPLETE.md)  
**Delivery record:** [PROJECT_STATE_A3_COMPLETE.md](PROJECT_STATE_A3_COMPLETE.md)

---

## Mission

Replace A1/A2 stubs with **real external integrations** while preserving contracts-first boundaries:

- Worker: GitHub Copilot PR adapter (real issue dispatch, PR monitoring)
- Reviewer: Perplexity API (structured verdict)
- Control-plane: GitHub webhook ingestion → internal run events
- Config: Adapter selection by `task.workerAdapterId`

**Principle:** Provider-specific code stays in adapter/integration packages; worker and orchestrator consume internal contracts only.

---

## Human Prerequisites

Before coding A3.1, complete [HUMAN_ACTIONS.md](../../HUMAN_ACTIONS.md) §4 and §7:

1. Target GitHub repo (`owner/name`)
2. Auth: PAT or GitHub App credentials in `.env`
3. Perplexity API key in `.env`
4. Decision on webhook tunnel strategy (local ngrok vs staging deploy)
5. Confirm Copilot/agent availability on target repo

---

## Proposed Sub-Milestones

### A3.1 — Perplexity Reviewer Wiring

**Goal:** Replace placeholder review in `run-task.processor.ts` with `@acp/reviewer-perplexity`.

**Scope:**
- Instantiate `PerplexityReviewer` when `ACP_PERPLEXITY_API_KEY` is set
- Build prompt from evidence bundle via existing `prompt-builder.ts`
- Normalize response via `verdict-normalizer.ts` → `ReviewDecision` contract
- Graceful fallback / clear error when key missing (dev without API)
- Redact API key from logs (per `docs/security-secrets.md`)

**Acceptance:**
- With API key: task run produces real `ReviewDecision` in events
- Without key: documented dev fallback (stub or skip with warning)
- Unit tests for parser/normalizer (no live API in CI by default)

**Files:** `packages/reviewer-perplexity/`, `apps/worker/src/processors/run-task.processor.ts`

---

### A3.2 — GitHub Integration Layer

**Goal:** Wire `packages/github-integration` for authenticated API calls.

**Scope:**
- Token/App auth from env (`ACP_GITHUB_TOKEN` or App JWT flow)
- Thin client for: issues, PRs, comments, check runs (as needed by adapter)
- Error mapping to internal error types
- Integration test with mocked HTTP (or recorded fixtures)

**Acceptance:**
- Can fetch repo metadata and create issue comment with valid token
- No raw Octokit responses leak past integration package boundary

**Files:** `packages/github-integration/`, `.env.example` (document vars)

---

### A3.3 — Copilot PR Adapter (Real Execution)

**Goal:** Replace stub behavior in `packages/adapter-copilot-pr`.

**Scope:**
- `issue-dispatcher.ts` — dispatch agent task to GitHub (Copilot path)
- `pr-monitor.ts` — poll/webhook-driven status until PR ready
- `copilot-event-mapper.ts` — map GitHub events → adapter status
- `collectReferences` returns real PR/issue URLs
- Feature flag or env gate for "live" vs "stub" mode during transition

**Acceptance:**
- End-to-end: submit task with real repo → adapter creates/tracks work → evidence references real GitHub URLs
- Stub mode still works for CI without secrets

**Files:** `packages/adapter-copilot-pr/`, `config/agents/copilot-pr.yaml`

---

### A3.4 — Webhook Processing

**Goal:** GitHub webhooks update run state asynchronously.

**Scope:**
- Verify signature using `ACP_GITHUB_WEBHOOK_SECRET`
- Parse supported events → enqueue internal jobs or update projection
- Idempotency for duplicate deliveries
- Document webhook URL and tunnel setup in SETUP.md

**Acceptance:**
- Simulated webhook (test fixture) updates run projection
- Invalid signature rejected with 401

**Files:** `apps/control-plane/src/routes/webhooks.route.ts`, worker sync queue

---

### A3.5 — Dynamic Adapter Selection & Config

**Goal:** Task specifies adapter; config YAML influences policy defaults.

**Scope:**
- Resolve adapter from `task.workerAdapterId` (not hardcoded import)
- Load agent YAML from `config/agents/` at startup or on demand
- Wire review policy from `config/default-review-policy.yaml` (minimal path)

**Acceptance:**
- Submit task with `workerAdapterId: copilot-pr` uses Copilot adapter
- Missing adapter fails with clear error

---

### A3.6 — A3 E2E & Documentation

**Goal:** Validate integration path and document secrets/setup.

**Scope:**
- E2E with mocks for CI; optional `@e2e-live` tag for manual run with secrets
- Update `DEVELOPMENT.md`, `HUMAN_ACTIONS.md`, `SETUP.md`
- `A3_CHECKLIST.md` for tracking

**Acceptance:**
- CI passes without secrets
- Documented manual live test procedure

---

## Suggested Order

```
A3.1 (reviewer) → A3.2 (github client) → A3.3 (adapter) → A3.4 (webhooks) → A3.5 (config) → A3.6 (e2e/docs)
```

Reviewer first unblocks meaningful orchestrator decisions without waiting for full Copilot flow.

---

## Out of Scope for A3

- Multi-adapter production routing (aider, claude-code, etc.)
- Remediation loops with policy caps (A4)
- GitHub Actions CI for full live stack
- Production deployment / Kubernetes

---

## Validation Strategy

| Sub-milestone | Validation |
|---------------|------------|
| A3.1 | Unit tests + manual run with Perplexity key |
| A3.2 | Mocked HTTP integration test |
| A3.3 | Manual task against your test repo |
| A3.4 | Webhook fixture test + tunnel smoke (human) |
| A3.5 | CLI submit with adapter id |
| A3.6 | `pnpm test` + optional live checklist |

---

## Branch Strategy

- Continue on `a2-operational-foundation` or create `a3-real-integrations` after A2 merge
- Tag: `a2-complete` after PR merge (human: push tag)

---

**Awaiting:** Human decisions from HUMAN_ACTIONS.md §7, then proceed with A3.1.
