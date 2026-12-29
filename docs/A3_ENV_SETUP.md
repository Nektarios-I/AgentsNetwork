# A3 environment variables — copy into `.env`

> **Historical document.** ACP is a completed experiment. This text is not current; see the [case study](CASE_STUDY.md).

When you are ready to enable live integrations, add these to your project `.env` file (never commit it).

```env
# --- GitHub (worker adapter: issue dispatch) ---
# Create a fine-grained PAT with Issues + Pull requests read/write on your target repo.
ACP_GITHUB_TOKEN=

# Optional: override API host (enterprise GitHub)
# ACP_GITHUB_API_BASE_URL=https://api.github.com

# --- GitHub webhooks (control-plane: /webhooks/github) ---
# Random secret string; same value in GitHub App/webhook settings.
ACP_GITHUB_WEBHOOK_SECRET=

# Development only: allow unsigned webhooks when secret is empty (default: true in dev)
ACP_GITHUB_WEBHOOK_ALLOW_UNSIGNED=true

# --- Perplexity (worker reviewer) ---
# From https://www.perplexity.ai/settings/api
ACP_PERPLEXITY_API_KEY=
ACP_PERPLEXITY_MODEL=sonar

# --- GitHub App auth (alternative to PAT) ---
# ACP_GITHUB_APP_ID=
# ACP_GITHUB_APP_PRIVATE_KEY=
# ACP_GITHUB_APP_INSTALLATION_ID=

# Optional: override API host
# ACP_PERPLEXITY_API_BASE_URL=https://api.perplexity.ai
```

## What each variable enables

| Variable | Without it | With it |
|----------|------------|---------|
| `ACP_GITHUB_TOKEN` | Copilot adapter runs in **stub** mode (internal IDs only) | Creates real GitHub issues and remediation comments |
| `ACP_GITHUB_APP_ID` + `ACP_GITHUB_APP_PRIVATE_KEY` + `ACP_GITHUB_APP_INSTALLATION_ID` | Falls back to stub without PAT | Live GitHub via App installation token |
| `ACP_PERPLEXITY_API_KEY` | Reviewer returns **stub** approve-with-notes | Calls Perplexity API for structured verdict |
| `ACP_CURSOR_API_KEY` | `cursor-agent` adapter runs in **stub** mode | Launches Cursor SDK agents (local or cloud) |
| `ACP_GITHUB_WEBHOOK_SECRET` | Dev accepts unsigned webhooks if `ACP_GITHUB_WEBHOOK_ALLOW_UNSIGNED=true` | Verifies `X-Hub-Signature-256` on `/webhooks/github` |

## Target repo for live GitHub tests

When submitting tasks with a live token, set the repository to one you control:

```powershell
node scripts/dev-cli.mjs task submit --owner YOUR_GITHUB_USER --repo YOUR_REPO --objective "Live integration test"
```

## Webhook tunnel (live GitHub → local control-plane)

1. Start dev stack: `node scripts/dev.mjs`
2. Start tunnel: `ngrok http 3000` (or Cloudflare Tunnel)
3. In GitHub App/webhook settings, set URL to: `https://<tunnel-host>/webhooks/github`
4. Set webhook secret to match `ACP_GITHUB_WEBHOOK_SECRET`

## Verify modes after setting variables

Restart the dev stack, then check startup logs:

- Worker should log `githubMode: live` when `ACP_GITHUB_TOKEN` is set
- Worker should log `perplexityMode: live` when `ACP_PERPLEXITY_API_KEY` is set

Submit a task and inspect run metadata:

```powershell
node scripts/dev-cli.mjs task submit --objective "mode check"
node scripts/dev-cli.mjs run status <runId>
```

Look for `workerOutcome.githubMode` and `workerOutcome.reviewerMode` in the response metadata.
