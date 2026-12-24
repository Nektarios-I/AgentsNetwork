# Project State: Milestone A3 Complete

**Date:** 2026-07-14  
**Branch:** `a2-operational-foundation`  
**Status:** COMPLETE — code ready; secrets are human-only setup

---

## Executive Summary

Milestone A3 wires **real external integrations** with automatic **stub/live switching** based on environment variables. All code paths are implemented; only credentials and GitHub account setup require human action.

---

## What A3 Delivered

### Integration modes
- `resolveIntegrationConfiguration()` — `stub` vs `live` from env
- Worker logs `githubMode` and `perplexityMode` at startup

### Perplexity reviewer (A3.1)
- Live API via `PerplexityReviewer` when `ACP_PERPLEXITY_API_KEY` is set
- Stub `approve_with_notes` when key is missing

### GitHub integration (A3.2–A3.3)
- `GitHubClient` + `IssuesClient.createIssue()`
- `CopilotPrAdapter` live mode creates GitHub issues with `Run ID:` in body
- Stub mode preserves local dev without credentials

### Webhooks (A3.4–A3.7)
- `POST /webhooks/github` — signature verify (when secret set) or unsigned dev mode
- Enqueues `sync-events` jobs
- Worker updates run projection with GitHub events + PR metadata

### Dynamic execution (A3.5)
- Task snapshot in `RunTaskJobData`
- `resolveWorkerAdapter()` by `workerAdapterId`
- Policy loaded from `config/policies/<profile>.yaml`

### Tests
- `tests/integration/a3-integration-modes.test.ts`
- `tests/integration/a3-policy-webhook.test.ts`
- `tests/e2e/github-webhook.e2e.ts`

---

## Human-only remaining setup

See **[docs/A3_ENV_SETUP.md](../A3_ENV_SETUP.md)** and **[HUMAN_ACTIONS.md](../../HUMAN_ACTIONS.md)**.

| You must provide | Enables |
|------------------|---------|
| `ACP_GITHUB_TOKEN` | Live issue dispatch to your repo |
| `ACP_PERPLEXITY_API_KEY` | Live Perplexity review |
| `ACP_GITHUB_WEBHOOK_SECRET` + tunnel | Verified webhooks from GitHub |
| Target `--owner` / `--repo` | Repo you control |

Everything else works in stub mode today.

---

## Validation

```powershell
pnpm test
pnpm test:e2e
node scripts/dev.mjs
node scripts/dev-cli.mjs task submit --objective "A3 complete"
```

---

## Next milestone (A4+)

- Remediation loops with policy caps
- Additional adapters (aider, claude-code, etc.)
- GitHub App JWT auth (optional upgrade from PAT)
- Production deployment / CI live tests
