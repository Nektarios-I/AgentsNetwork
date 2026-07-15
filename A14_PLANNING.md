# Milestone A14 Planning: Run History & GitHub CI Metadata

**Date:** 2026-07-15  
**Status:** COMPLETE  
**Prerequisite:** [PROJECT_STATE_A13_COMPLETE.md](PROJECT_STATE_A13_COMPLETE.md)

---

## Mission

Expose recent run history for operators (and the UI thread), and capture GitHub `check_run` CI conclusions on run projections.

---

## Delivered

### A14.1 — Run history API
- `RunProjectionStore.listRecent()` backed by Redis sorted set index
- `GET /runs?limit=20` on control-plane
- `node scripts/dev-cli.mjs run list --limit 20`

### A14.2 — GitHub check_run metadata
- `readCheckRunSnapshot()` maps webhook payloads
- `githubCheckRun` stored on run projection metadata

---

## Usage

```powershell
node scripts/dev-cli.mjs run list
node scripts/dev-cli.mjs run list --limit 50
curl http://127.0.0.1:3000/runs?limit=10
```

---

## Next (A15+)

- Live backends for scaffold adapters (`claude-code`, `gemini-cli`, `continue`)
- GitHub check status aggregation on run completion gate
- UI milestone integration (separate thread)
