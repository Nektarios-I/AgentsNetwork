## Summary

- Completes the local **A2–A21** operational foundation on `a2-operational-foundation` (integrations, adapters, checks, webhooks, deploy/OTEL/release plumbing).
- **A22** adds ship readiness: version `0.2.0`, changelog, handoff/state docs, README/DEVELOPMENT truth-up, and a human ship checklist.
- Does **not** require live GitHub/Cursor/Perplexity secrets to merge; stub mode remains the default for CI.

## Test plan

- [ ] CI `verify` (bootstrap) green
- [ ] CI `e2e` green (Redis service)
- [ ] CI `docker-build` green
- [ ] Spot-check README project status shows A21/A22 complete (not “Next: A16+”)
- [ ] After merge (optional): push `v0.2.0` and confirm `release-images` publishes to GHCR

## Notes for reviewers

- Large diff by design (many milestones on one long-lived branch). Prefer milestone commits over rewriting history.
- Optional `apps/acp-ui` personal control panel may have additional uncommitted work on the machine — treat UI follow-ups as a separate PR if needed.
- Human follow-up after merge: [docs/A22_SHIP_CHECKLIST.md](A22_SHIP_CHECKLIST.md).
