# A7 Checklist

**Status:** COMPLETE (2026-07-14)

- [x] `packages/adapter-cursor-agent` with stub/live modes
- [x] `@cursor/sdk` integration (`Agent.create`, `Agent.resume`)
- [x] `ACP_CURSOR_API_KEY` config-loader switching
- [x] Worker resolver + `AdapterRunRecordStore` wiring
- [x] `config/agents/cursor-agent.yaml` + app.config enabled list
- [x] dev-cli `--adapter cursor-agent`
- [x] Tests (34 unit + 3 e2e)

See [PROJECT_STATE_A7_COMPLETE.md](PROJECT_STATE_A7_COMPLETE.md).

## Try cursor-agent (stub)

```powershell
node scripts/dev-cli.mjs task submit --adapter cursor-agent --objective "cursor demo"
node scripts/dev-cli.mjs run follow <runId>
```

## Live mode

Set `ACP_CURSOR_API_KEY` per [docs/A7_CURSOR_AGENT_SETUP.md](docs/A7_CURSOR_AGENT_SETUP.md).
