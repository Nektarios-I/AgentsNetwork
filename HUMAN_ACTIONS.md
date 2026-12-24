# Human-Only Actions Checklist

Actions that **only you** can perform. All A3 code is complete — stub mode works without these; add them when you want live GitHub/Perplexity.

## Only things left for you (A3)

| # | Action | When |
|---|--------|------|
| H1 | Copy secrets into `.env` | Ready for live integrations (dispatch **and** remediation comments) |
| H2 | Pick GitHub repo (`--owner` / `--repo`) | Live adapter tests |
| H3 | Start webhook tunnel (ngrok etc.) | Live GitHub → local webhooks |
| H4 | Create GitHub PAT or App | Live API access |
| H5 | Create Perplexity API key | Live reviewer |
| H6 | Create Cursor API key | Live `cursor-agent` adapter |

**Ask the agent:** *"What env vars do I need?"* → it reads **[docs/A3_ENV_SETUP.md](docs/A3_ENV_SETUP.md)** and gives exact lines to paste.

---

Actions that **only you** can perform — agents cannot do these on your behalf. When you ask *"what do I need to do?"*, refer to this file (or ask the agent to read it and give you the exact next steps).

**How to use:** Work top-to-bottom for first-time setup. For A3, jump to the **A3 — External Integrations** section.

**When you ask "what env vars do I need?"** → the agent will read **[docs/A3_ENV_SETUP.md](docs/A3_ENV_SETUP.md)** and give you the exact `.env` block to paste.

---

## 1. One-Time Machine Setup

| # | Action | Why (agent cannot do it) | How |
|---|--------|--------------------------|-----|
| 1.1 | Install **Node.js 20+** | Requires OS-level install | Download from [nodejs.org](https://nodejs.org) or use nvm; verify with `node -v` |
| 1.2 | Install **WSL Ubuntu** (Windows) | Requires Windows feature + distro install | `wsl --install -d Ubuntu` (reboot if prompted) |
| 1.3 | Install **Redis in WSL** | Requires `apt` inside WSL | `wsl -e bash -lc "sudo apt update && sudo apt install -y redis-server"` |
| 1.4 | *(Optional)* Install **Docker Desktop** | Alternative to WSL Redis | Only if you prefer Docker over WSL for Redis |
| 1.5 | Clone / open this repo | Needs your filesystem / git credentials | `git clone <repo-url>` or open existing folder in Cursor |

---

## 2. Every Dev Session (Local Stack)

| # | Action | When | Command |
|---|--------|------|---------|
| 2.1 | Start **WSL Redis** | Before `dev.mjs` or `test:e2e` | `wsl -e bash -lc "sudo service redis-server start"` |
| 2.2 | Verify Redis | If apps fail to connect | `wsl -e bash -lc "redis-cli ping"` → expect `PONG` |
| 2.3 | Bootstrap workspace | First time or after dependency changes | `node scripts/bootstrap.mjs` |
| 2.4 | Start dev stack | Daily development | `node scripts/dev.mjs` (terminal 1) |
| 2.5 | Stop dev stack | When done | `node scripts/dev-down.mjs` or Ctrl+C in dev terminal |

**Note:** Use `127.0.0.1` for Redis, not `localhost` (Windows IPv6 issue).

---

## 3. Environment File (`.env`)

| # | Action | Why | How |
|---|--------|-----|-----|
| 3.1 | Create `.env` from template | `.env` is gitignored; agent must not commit secrets | Copy `.env.example` → `.env` (bootstrap does this if missing) |
| 3.2 | Review local ports | Avoid conflicts with other apps | Default: HTTP `3000`, Redis `6379`, E2E `3099` |
| 3.3 | Set secrets when A3 starts | API keys are yours only | See section 4 below — **do not commit `.env`** |

---

## 4. A3 — External Integrations (Secrets & Accounts)

These are **required before real GitHub/Copilot/Perplexity integration works**. Agents can wire code; you must provision credentials.

### 4.1 GitHub — Choose auth model

Pick **one** primary path (agent will implement against your choice):

| Option | Best for | You must create |
|--------|----------|-----------------|
| **A. Personal Access Token (PAT)** | Quick local dev, single repo | Fine-grained or classic PAT with repo + PR scope |
| **B. GitHub App** | Production, webhooks, least privilege | GitHub App + install on target repo/org |

### 4.2 GitHub — PAT path (simplest for A3 dev)

| # | Action | Details |
|---|--------|---------|
| 4.2.1 | Create PAT | GitHub → Settings → Developer settings → Fine-grained tokens |
| 4.2.2 | Grant scopes | Repo: contents, issues, pull requests; metadata read |
| 4.2.3 | Add to `.env` | `ACP_GITHUB_TOKEN=ghp_...` |
| 4.2.4 | Pick target repo | Decide `owner/repo` for test tasks (must be a repo you control) |

### 4.3 GitHub — App path (recommended for webhooks)

| # | Action | Details |
|---|--------|---------|
| 4.3.1 | Create GitHub App | GitHub → Settings → Developer settings → GitHub Apps |
| 4.3.2 | Set permissions | Issues, PRs, checks, contents (read/write as needed) |
| 4.3.3 | Subscribe to events | `pull_request`, `issue_comment`, `check_run`, `workflow_run` (as needed) |
| 4.3.4 | Install app on repo/org | Note installation ID |
| 4.3.5 | Generate private key | Download `.pem` — store securely, never commit |
| 4.3.6 | Add to `.env` | `ACP_GITHUB_APP_ID`, `ACP_GITHUB_APP_PRIVATE_KEY` (or path to PEM file — confirm with agent) |
| 4.3.7 | Set webhook secret | Generate random string → `ACP_GITHUB_WEBHOOK_SECRET` |

### 4.4 GitHub — Webhook delivery (for live events)

| # | Action | Details |
|---|--------|---------|
| 4.4.1 | Expose control-plane to GitHub | Local dev needs a tunnel (ngrok, Cloudflare Tunnel, etc.) |
| 4.4.2 | Configure webhook URL | `https://<your-tunnel>/webhooks/github` (exact path — confirm in code) |
| 4.4.3 | Paste webhook secret | Same value as `ACP_GITHUB_WEBHOOK_SECRET` |
| 4.4.4 | Keep tunnel running | While testing webhook flow |

**Agent cannot:** create GitHub apps, PATs, install apps, or configure webhooks in your GitHub account.

### 4.5 Perplexity — Reviewer API

| # | Action | Details |
|---|--------|---------|
| 4.5.1 | Create Perplexity account | [perplexity.ai](https://www.perplexity.ai) |
| 4.5.2 | Generate API key | Perplexity API settings |
| 4.5.3 | Add to `.env` | `ACP_PERPLEXITY_API_KEY=pplx-...` |
| 4.5.4 | Confirm model | Default in config: `sonar` (`ACP_PERPLEXITY_MODEL` if overridden) |
| 4.5.5 | Monitor usage/billing | API calls cost money — set limits in Perplexity dashboard |

**Agent cannot:** create API keys or accept billing on your account.

### 4.6 Copilot / GitHub Agent worker path

| # | Action | Details |
|---|--------|---------|
| 4.6.1 | Confirm Copilot access | Repo must have GitHub Copilot / agent features enabled for your org |
| 4.6.2 | Confirm agent dispatch works | May require org policy approval for Copilot coding agent |
| 4.6.3 | Provide test issue/PR workflow | You define which repo and branch policy the agent should use |

**Agent cannot:** enable Copilot for your org or approve enterprise policies.

---

## 5. Git & GitHub (Repository Operations)

| # | Action | When | How |
|---|--------|------|-----|
| 5.1 | Create GitHub repo + `origin` | Before any push (this clone may have **no remote**) | GitHub → New repository; then `git remote add origin <url>` |
| 5.2 | Push branch to remote | Before PR | `git push -u origin a2-operational-foundation` (also push `master` if needed as PR base) |
| 5.3 | Create pull request | After A22 | GitHub UI or `gh pr create` — body template: [docs/A22_PR_BODY.md](docs/planning/A22_PR_BODY.md) |
| 5.4 | Review & merge PR | After CI green | Your approval in GitHub |
| 5.5 | Tag `v0.2.0` | After merge (optional release) | `git tag -a v0.2.0 -m "..."` then `git push origin v0.2.0` — triggers GHCR/cosign/SBOM |
| 5.6 | Approve agent plan | Before large work | Reply in chat: "proceed", "approved", etc. |

**Full A22 ship steps:** [docs/A22_SHIP_CHECKLIST.md](docs/planning/A22_SHIP_CHECKLIST.md)

---

## 6. Validation You Should Run (Sign-Off)

Agents run tests in their environment; **you** should confirm on your machine:

```powershell
# A2 gate (done at sign-off)
wsl -e bash -lc "sudo service redis-server start"
node scripts/bootstrap.mjs
node scripts/resolve-pnpm.mjs test
node scripts/resolve-pnpm.mjs run test:e2e
node scripts/dev.mjs
node scripts/dev-cli.mjs task submit --objective "human sign-off"
node scripts/dev-down.mjs
```

| # | Action | Pass criteria |
|---|--------|---------------|
| 6.1 | Bootstrap | No errors; typecheck + unit tests pass |
| 6.2 | E2E | `test:e2e` passes with Redis up |
| 6.3 | Manual smoke | Task submits, worker processes, run reaches terminal state |
| 6.4 | Sign off milestone | Tell agent: "A2 signed off" or "proceed to A3" |

---

## 7. A3 Prep — Decisions Only You Can Make

Before A3 implementation starts, decide and tell the agent:

| # | Decision | Options / notes |
|---|----------|-----------------|
| 7.1 | **Target GitHub repo** | `owner/name` for integration tests |
| 7.2 | **Auth model** | PAT vs GitHub App (section 4) |
| 7.3 | **Webhook strategy** | Tunnel for local dev vs deploy to staging first |
| 7.4 | **Perplexity budget** | OK to call live API in dev? |
| 7.5 | **Copilot availability** | Is Copilot agent dispatch enabled on target repo? |
| 7.6 | **A3 scope order** | Default: Perplexity reviewer → GitHub adapter → webhooks |

---

## 8. Security Reminders (Always Human)

- Never commit `.env`, PEM files, or API keys
- Never paste live secrets into chat if avoidable (use "I set ACP_GITHUB_TOKEN in .env")
- Rotate tokens if accidentally exposed
- Use fine-grained PATs or GitHub Apps with minimum permissions
- See [docs/security-secrets.md](docs/security-secrets.md)

---

## 9. Quick "What Do I Do Now?" Index

| Situation | Jump to |
|-----------|---------|
| First time on this machine | §1 → §2 → §3 → §6 |
| Starting A3 integrations | §4 → §7 |
| Redis connection errors | §2.1–2.2 |
| Need GitHub webhook testing | §4.4 |
| Need Perplexity reviewer live | §4.5 |
| Milestone sign-off / PR | §5 → §6 |
| Ship / remote / `v0.2.0` tag | §5 + [docs/A22_SHIP_CHECKLIST.md](docs/planning/A22_SHIP_CHECKLIST.md) |
| Agent asks for approval | §5.6, §7 |

---

## 10. A22 — Ship gate (what only you can finish)

Agents completed local docs, version `0.2.0`, and test gates. Remaining:

| # | Action | Why agent cannot finish |
|---|--------|-------------------------|
| S1 | Create GitHub repository | Needs your GitHub account |
| S2 | `git remote add origin` + push | No `origin` on this machine until you add it |
| S3 | Open & merge PR | Human review of large A2–A22 diff |
| S4 | Push `v0.2.0` tag | Publishes images; irreversible public release step |
| S5 | Confirm GHCR packages permissions | Org/user settings on GitHub |

---

---

## 11. Autonomy M1 — Human approvals and questions (operator)

When a run pauses for human attention:

| State | What you do |
|-------|-------------|
| `awaiting_approval` | `node scripts/dev-cli.mjs run approvals list <runId>` then `run approvals decide <approvalId> --decision approve\|reject\|approve_with_constraints\|request_changes\|cancel` |
| `awaiting_human` | `node scripts/dev-cli.mjs run questions list <runId>` then `run questions respond <requestId> --action answer\|defer\|reject\|complete_manual` |
| UI | Open **Attention** (`/attention.html`) — same actions via CLI bridge |

**Secrets:** never paste API keys/tokens into approval comments, question answers, logs, or UI fields. Use `secret_ref` (env var name) + `completion_attestation` only. Put real values in local `.env`.

Progress handoffs for agents/LLMs:
- [docs/ACP_AUTONOMY_M1_PROGRESS_HANDOFF.md](docs/planning/ACP_AUTONOMY_M1_PROGRESS_HANDOFF.md)
- [docs/ACP_AUTONOMY_M2_PROGRESS_HANDOFF.md](docs/planning/ACP_AUTONOMY_M2_PROGRESS_HANDOFF.md) (collaboration loop / non-progress)

When a run pauses with reason mentioning **non-progress**, the worker/reviewer loop repeated the same blocking findings. Choose whether to change scope, provide clarification, or cancel — do not blindly approve endless retries.

---

**Last updated:** July 2026 (Autonomy M1)  
**Maintained for:** Agent handoff — update when release or live-integration steps change
