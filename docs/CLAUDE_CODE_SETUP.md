# Claude Code setup

ACP can use Claude Code as the worker, as the reviewer, or as both. It uses your claude.ai plan, not an API key.
**Three small live runs were completed on 25 December 2026** on Windows with Claude Code 2.1.302. The pause at the plan
limit is tested with a stand-in only.

## Before you start

1. Install Claude Code 2.1.277 or later and sign in with your subscription: `claude auth login`.
2. Turn off **usage credits** under Settings > Usage on claude.ai. Otherwise Anthropic can bill you when the plan is
   used up. ACP stops when it sees this coming, but it can only see what Claude Code reports.

## Settings

```env
ACP_CLAUDE_CODE_CLI_COMMAND=claude
# Git repository the agent may change
ACP_WORKSPACE_ROOT=C:\path\to\your-repo
# Tests the project. A live run cannot complete without it.
ACP_TEST_COMMAND=npm test

# Optional: a new, read-only session reviews each change
ACP_REVIEWER=claude-code

# Optional: models of the worker and of the reviewer (default: the one of Claude Code)
# ACP_CLAUDE_CODE_MODEL=
# ACP_REVIEWER_MODEL=
```

On Windows the command must be a program or a script, not a `.cmd` file. For an npm installation, give the path of
its `cli.js`.

```powershell
node scripts/dev-cli.mjs task submit --adapter claude-code --objective "Add a test for the parser"
```

## What Claude can do

| | Worker | Reviewer |
|---|---|---|
| Read files of the run's folder | yes | yes, in a copy |
| Change files there | yes, except `.git` and `.claude` | no |
| Run commands, use the web or MCP servers | no | no |
| Read or change other folders | no | no |

ACP runs the tests itself and sends failures and review findings back to the same session. Your own Claude Code
settings, hooks and plugins are not loaded.

## When the plan is used up

The run shows `plan_limit` and continues by itself after the reset. ACP must be running then. Other Claude Code runs
wait as well. Reviewing with Claude Code uses the same plan as the work.

## Known limits

- A model reviewing the work of the same model can share its blind spots. Another reviewer is more independent.
- Claude cannot install packages. Use `ACP_SETUP_COMMAND` for that.
- Session files stay in `.acp/artifacts/claude-code` and in Claude Code's own folder.
