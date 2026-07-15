# Milestone A18 Planning: Log Offset Resume & Required Check Allowlist

**Date:** 2026-07-15  
**Status:** COMPLETE  
**Prerequisite:** [A17_PLANNING.md](A17_PLANNING.md)

---

## Mission

Resume adapter log tailing across CLI/API sessions and scope GitHub check gates to policy-defined required checks.

---

## Delivered

### A18.1 — Persisted log offsets
- `adapterLogTail` on run metadata (`stdout`, `stderr`, `updatedAt`)
- `GET /runs/:runId/logs` uses stored offsets when `offset` query is omitted
- Persists `nextOffset` after each read (`persist=false` to skip)
- `dev-cli run follow --logs` resumes from server offsets by default

### A18.2 — Required-check allowlist
- `validation.requiredGitHubChecks: string[]` on `PolicyConfig`
- Gate evaluates only allowlisted checks; missing entries count as pending
- `strict-review-policy.yaml` requires `ci` and `lint`

---

## Examples

```powershell
# Resume from last offset (server-side)
node scripts/dev-cli.mjs run logs <runId>

# Explicit offset (does not rely on stored default)
node scripts/dev-cli.mjs run logs <runId> --offset 0

curl "http://127.0.0.1:3000/runs/<runId>/logs?stream=stdout"
```

```yaml
validation:
  requireChecksSummary: true
  blockOnFailedGitHubChecks: true
  requiredGitHubChecks:
    - ci
    - lint
```

---

## Next (A19+)

- Commit A16–A18 batch and open PR for `a2-operational-foundation`
- Webhook replay / dedup for GitHub check events
- UI log viewer (separate thread)
