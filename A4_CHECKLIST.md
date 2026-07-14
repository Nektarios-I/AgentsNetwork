# A4 Checklist: Remediation Loops

**Status:** COMPLETE (2026-07-14)

See [PROJECT_STATE_A4_COMPLETE.md](PROJECT_STATE_A4_COMPLETE.md).

## Sub-Milestones

- [x] **A4.1** Remediation policy caps (`maxCycles`, enabled flag)
- [x] **A4.2** Remediation queue + processor
- [x] **A4.3** Run-task continuation / re-execution
- [x] **A4.4** Stub review simulation (`remediate-once`)
- [x] **A4.5** Aider adapter registration
- [x] **A4.6** Tests (unit + integration + e2e)

## Dev testing

```powershell
# Simulated remediation cycle (no secrets)
node scripts/dev-cli.mjs task submit --objective "remediation test"
# Or POST /tasks with metadata: { "reviewSimulation": "remediate-once" }

# Force stub reviewer to always request changes
# Add to .env: ACP_STUB_REVIEWER_VERDICT=request_changes
```

## Validation

```powershell
pnpm test
pnpm test:e2e
```
