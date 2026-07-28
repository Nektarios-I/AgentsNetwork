# ACP Autonomy M4 — Progress Handoff (for external LLM)

**Date:** 2026-07-28  
**Status:** COMPLETE — Milestone 4 operator CLI completion; awaiting M5 approval  
**Branch:** `cursor/acp-autonomy-m3-usage-budget-db64`  
**Prior handoff:** `docs/ACP_AUTONOMY_M3_PROGRESS_HANDOFF.md`  
**Planning:** `docs/ACP_AUTONOMY_AND_OPERATOR_IMPLEMENTATION_PLAN.md` §8 M4  

---

## 1. Mission completed in M4

Operator CLI parity completion for M4 scope:

1. Add missing operator command: `policy inspect <policyProfile>`
2. Add usage reporting command: `run usage report <runId>`
3. Keep machine-readable output (`--json`) and explicit non-zero exits on invalid inputs
4. Add CLI integration tests covering help/json and failure exits

Do **not** start M5+ unless a human explicitly approves.

---

## 2. What changed

### CLI
- `scripts/dev-cli.mjs`
  - Added `policy inspect <policyProfile>`
  - Added `run usage report <runId>`
  - Added `--no-json` for human-readable output on supported commands
  - Added strict argument validation and clear errors for missing args

### Tests
- `tests/integration/dev-cli-m4.test.ts`
  - `--help` exits `0` and includes new commands
  - `policy inspect --json` returns stable parseable output
  - `policy inspect --no-json` prints raw YAML
  - `policy inspect` without profile exits non-zero
  - `run usage report` without run id exits non-zero

---

## 3. Observed validation

| When (UTC) | Command | Result |
|------------|---------|--------|
| 2026-07-28 | `vitest run tests/integration/dev-cli-m4.test.ts` | **5** passed |
| 2026-07-28 | `vitest run --exclude 'tests/e2e/**'` | **169** passed |
| 2026-07-28 | `pnpm -r typecheck` | Pass |
| — | `pnpm test:e2e` | Not run (recommended) |

---

## 4. Out of scope / next

- **M5:** UI vertical slices/enrichment using stabilized CLI/API surfaces
- Optional: add dedicated UI bridge for `policy inspect` and usage report views
- Optional: real-stack E2E covering usage report after budget transitions

---

## 5. Change log

| Timestamp (UTC) | Change |
|-----------------|--------|
| 2026-07-28 | M4 started after human approval |
| 2026-07-28 | CLI completion commands + tests implemented and validated |

