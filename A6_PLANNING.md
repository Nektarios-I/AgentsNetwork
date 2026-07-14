# Milestone A6 Planning: Durable State, Policy Enforcement & GitHub App Auth

**Date:** 2026-07-14  
**Status:** COMPLETE (compatibility hardening sprint)  
**Prerequisite:** [PROJECT_STATE_A5_COMPLETE.md](PROJECT_STATE_A5_COMPLETE.md)

---

## Mission

Harden A2–A5 integration paths for production readiness: durable adapter state, full policy enforcement, failure handling, and GitHub App authentication.

---

## Delivered in this sprint

### A6.1 — Cross-batch compatibility fixes
- Redis-backed `AdapterRunRecordStore` for durable copilot follow-up state
- Webhook PR numbers synced to adapter records
- Remediation follow-up context built from projection + task metadata
- Early run projection seeded at task submit (control-plane) and worker accept
- Distinct `remediation_followup_sent` event (no duplicate `remediation_requested`)
- Run failure projection on worker exceptions
- Live Perplexity errors escalate instead of hanging jobs

### A6.2 — Policy enforcement
- `minEvidenceLevel` enforced in review gate
- `blockOnVerdicts` / `blockOnSeverities` from policy YAML
- `requireExplicitBlockingIssues` before remediation
- Policy `actions.on*` mapped in next-action resolver
- Evidence builder reaches `sufficient` when references + summary present

### A6.3 — GitHub App auth foundation
- `ACP_GITHUB_APP_ID`, `ACP_GITHUB_APP_PRIVATE_KEY`, `ACP_GITHUB_APP_INSTALLATION_ID`
- JWT creation + installation access token fetch
- `resolveGitHubClientFromConfig()` async path in worker adapter resolution

---

## Human-only (unchanged + App auth)

| Variable | Purpose |
|----------|---------|
| `ACP_GITHUB_TOKEN` | PAT live mode (existing) |
| `ACP_GITHUB_APP_ID` | GitHub App ID |
| `ACP_GITHUB_APP_PRIVATE_KEY` | PEM private key (`\n` escaped in `.env`) |
| `ACP_GITHUB_APP_INSTALLATION_ID` | Installation ID for target org/repo |
| `ACP_PERPLEXITY_API_KEY` | Live reviewer |
| `ACP_GITHUB_WEBHOOK_SECRET` | Webhook verification |

PAT and App auth are alternatives — App credentials take precedence when all three app vars are set.

---

## Remaining (A6+)

- Live Copilot agent dispatch (beyond issue creation)
- Production deployment manifests
- Observability export (metrics/traces)
- Remove or implement dead `review-task` queue
