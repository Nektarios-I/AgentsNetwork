# Milestone A22 Planning: Ship Readiness & Release Gate

**Date:** 2026-07-20  
**Status:** COMPLETE  
**Prerequisite:** [A21_PLANNING.md](A21_PLANNING.md)

---

## Mission

Make the completed A2–A21 surface on `a2-operational-foundation` documentable, reviewable, and ready for a human-driven remote PR and `v0.2.0` release — without adding new product features or touching `apps/acp-ui`.

---

## Choices locked for this milestone

| Decision | Choice |
|----------|--------|
| Milestone type | Ship readiness (not per-repo checks / App multi-install) |
| UI | Out of scope — leave uncommitted UI WIP alone |
| Package version | `0.2.0` (tag push remains human-only) |
| Local default branch documented | `master` (CI already accepts `main` and `master`) |
| Product features deferred | Per-repo required-check maps; GitHub App installation routing; multi-tenant auth |

---

## Delivered

### A22.1 — Truth docs
- `PROJECT_HANDOFF_A21.md` — paste-ready handoff for new threads
- `PROJECT_STATE_A21_COMPLETE.md` — A21 delivery record
- README / DEVELOPMENT refreshed through A21; A22 marked complete
- `HUMAN_ACTIONS.md` ship section for remote / PR / tag

### A22.2 — Release package
- Root `package.json` version → `0.2.0`
- `CHANGELOG.md` summarizing A9–A21 deploy/operator work
- `docs/A22_SHIP_CHECKLIST.md` — human ship steps

### A22.3 — Local release validation
- Integration test asserts version, release workflow, and ship docs
- Unit/integration + e2e re-run as gate

### A22.4 — Ship packet
- Checklist for creating `origin`, pushing branch, opening PR, tagging `v0.2.0`
- Explicit note that agents cannot create the GitHub remote or push tags without human setup

---

## Out of scope (deferred)

- Opening/pushing the GitHub PR (requires remote — human)
- Pushing `v0.2.0` and verifying GHCR/cosign on GitHub Actions (human)
- Live GitHub / Cursor / Perplexity validation (secrets — human)
- `apps/acp-ui` webhook inspector / UI-5 uncommitted work (UI thread)
- Per-repo required-check policy overlays
- GitHub App multi-installation webhook routing

---

## Next (A23+)

After human remote + PR + optional `v0.2.0` tag:

- Operator workflow test hardening (webhook replay / check-gate fixtures)
- Or live integration smoke once secrets exist
- Or per-repo required-check maps if multi-repo operation is the next product need
