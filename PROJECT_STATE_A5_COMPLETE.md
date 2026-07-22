# Project State: Milestone A5 Complete

**Date:** 2026-07-14  
**Status:** COMPLETE

---

## Summary

A5 completes the **remediation delivery surface** and **adapter registry** for local/CI use. Follow-up instructions reach GitHub when a token is configured; otherwise stub mode records them for inspection.

---

## Key deliverables

| Area | Detail |
|------|--------|
| Live follow-up | Issue comment or PR review comment via GitHub API |
| Stub follow-up | `lastFollowupPreview` on adapter run record |
| Adapters | copilot-pr, aider, claude-code, gemini-cli, continue |
| Dev CLI | `--review-simulation remediate-once` |
| CI | bootstrap verify + Redis-backed e2e job |

---

## Human-only

Set `ACP_GITHUB_TOKEN` for live issue dispatch **and** live remediation comments. See [docs/A3_ENV_SETUP.md](docs/A3_ENV_SETUP.md).

---

## Validation

```powershell
pnpm test
pnpm test:e2e
node scripts/dev-cli.mjs task submit --review-simulation remediate-once --objective "A5 check"
```
