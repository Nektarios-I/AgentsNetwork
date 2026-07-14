# Milestone A5 Planning: Live Remediation Surface & Adapter Expansion

**Date:** 2026-07-14  
**Status:** COMPLETE  
**Prerequisite:** [PROJECT_STATE_A4_COMPLETE.md](PROJECT_STATE_A4_COMPLETE.md)

---

## Mission

Deliver live-ready remediation follow-up on GitHub, register remaining scaffold adapters, improve dev-cli ergonomics, and add CI e2e coverage.

---

## Delivered

### A5.1 — Live GitHub remediation follow-up
- `sendFollowup()` posts issue comments (or PR review comments when PR is linked)
- `@copilot` prefix via `formatCopilotRemediationComment()`
- Stub mode records follow-up preview without API calls

### A5.2 — Adapter expansion
- Registered: `claude-code`, `gemini-cli`, `continue` (plus existing `copilot-pr`, `aider`)
- Runtime package exports aligned to `src/*.ts` for Node strip-types

### A5.3 — Dev CLI
- `--review-simulation remediate-once` on `task submit`

### A5.4 — CI
- `verify` job uses `node scripts/bootstrap.mjs`
- `e2e` job runs with Redis service container

---

## Human-only (unchanged)

Live GitHub/Perplexity secrets — [docs/A3_ENV_SETUP.md](docs/A3_ENV_SETUP.md).

When `ACP_GITHUB_TOKEN` is set, remediation follow-ups post real issue/PR comments.

---

## Next (A6+)

- GitHub App JWT auth
- Live Copilot agent dispatch (beyond issue creation)
- Production deployment / observability export
