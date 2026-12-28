# Cursor Agent setup

> **Historical document.** ACP is a completed experiment. This text is not current; see the [case study](CASE_STUDY.md).

Use the `cursor-agent` worker adapter to run tasks through the [Cursor SDK](https://cursor.com/docs/sdk/typescript) (`@cursor/sdk`).

## Environment variables

Add to `.env` (never commit):

```env
# --- Cursor Agent (worker adapter: cursor-agent) ---
# User API key or team service-account key from Cursor Dashboard → Integrations
ACP_CURSOR_API_KEY=

# Optional: model id (default: composer-2.5)
ACP_CURSOR_MODEL=composer-2.5

# Runtime: local (default) or cloud
ACP_CURSOR_RUNTIME=local

# Local runtime workspace root (default: process.cwd())
ACP_CURSOR_WORKSPACE=C:\path\to\your-repo

# Cloud only: auto-create PR when agent finishes
# ACP_CURSOR_AUTO_CREATE_PR=true

# Async poll tuning for live cursor-agent completion
# ACP_ADAPTER_POLL_INTERVAL_MS=5000
# ACP_ADAPTER_POLL_MAX_ATTEMPTS=120

# Webhook fast-path (POST /webhooks/cursor when agent finishes)
# ACP_CURSOR_WEBHOOK_SECRET=
```

## What each variable enables

| Variable | Without it | With it |
|----------|------------|---------|
| `ACP_CURSOR_API_KEY` | `cursor-agent` runs in **stub** mode | Launches real Cursor SDK agents |
| `ACP_CURSOR_RUNTIME=cloud` | Uses local `cwd` workspace | Runs on Cursor cloud VM against cloned repo |
| `ACP_CURSOR_WORKSPACE` | Required for local runs | Git repository the agent may change |
| `ACP_CURSOR_AUTO_CREATE_PR` | No automatic PR | Cloud agent opens PR on completion |

## Submit a task with cursor-agent

```powershell
node scripts/dev-cli.mjs task submit --adapter cursor-agent --objective "Add README section for adapters"
node scripts/dev-cli.mjs run follow <runId>
```

Remediation follow-ups call `Agent.resume()` with reviewer instructions when a run enters the remediation loop.

## Verify mode

Restart dev stack and check worker startup logs for `cursorMode: live`.

```powershell
node scripts/dev.mjs
node scripts/dev-cli.mjs task submit --adapter cursor-agent --objective "mode check"
node scripts/dev-cli.mjs run status <runId>
```

Look for `workerOutcome.cursorMode` in run metadata.

## Auth notes

- Keys are read from `ACP_CURSOR_API_KEY` (same as SDK `CURSOR_API_KEY` convention).
- Cloud runs require `targetRepository.owner/name` on the task (mapped to `owner/name` repo slug).
- Local runs execute against `ACP_CURSOR_WORKSPACE`, which must be a Git repository. Set `ACP_TEST_COMMAND` to its test command.
