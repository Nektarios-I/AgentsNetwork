# Milestone A7 Planning: Cursor Agent Integration

**Date:** 2026-07-14  
**Status:** COMPLETE  
**Prerequisite:** [PROJECT_STATE_A6_COMPLETE.md](PROJECT_STATE_A6_COMPLETE.md)

---

## Mission

Integrate the Cursor SDK as a first-class worker adapter so ACP can dispatch implementation work to a Cursor agent (local or cloud) with stub/live switching like GitHub and Perplexity.

---

## Delivered

### A7.1 — `cursor-agent` adapter package
- `@acp/adapter-cursor-agent` implementing `AgentAdapter`
- Stub mode: structured prompt + recorded follow-ups
- Live mode: `Agent.create` / `Agent.resume` via `@cursor/sdk`

### A7.2 — Integration config
- `ACP_CURSOR_API_KEY` → live/stub
- `ACP_CURSOR_MODEL`, `ACP_CURSOR_RUNTIME`, `ACP_CURSOR_WORKSPACE`

### A7.3 — Worker wiring
- Registered in `resolve-adapter.ts`
- Uses `AdapterRunRecordStore` for durable agent/run IDs
- `cursorMode` in worker logs and run metadata

### A7.4 — Dev CLI
- `--adapter cursor-agent` on task submit

---

## Human-only

Set `ACP_CURSOR_API_KEY` — see [docs/A7_CURSOR_AGENT_SETUP.md](docs/A7_CURSOR_AGENT_SETUP.md).

---

## Next (A8+)

- Async Cursor run completion via polling/webhooks
- Cloud PR auto-create option
- Production deployment manifests
