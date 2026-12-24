# A5 Checklist

**Status:** COMPLETE (2026-07-14)

- [x] Live/stub `sendFollowup` for copilot-pr (issue + PR comment paths)
- [x] `@copilot` remediation comment formatting
- [x] Register claude-code, gemini-cli, continue adapters
- [x] dev-cli `--review-simulation`
- [x] CI bootstrap + e2e with Redis
- [x] Tests

See [PROJECT_STATE_A5_COMPLETE.md](PROJECT_STATE_A5_COMPLETE.md).

## Try remediation from CLI

```powershell
node scripts/dev-cli.mjs task submit --review-simulation remediate-once --objective "remediation demo"
node scripts/dev-cli.mjs run follow <runId>
```
