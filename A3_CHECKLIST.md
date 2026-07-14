# A3 Checklist: Real Integrations

**Branch:** `a2-operational-foundation`  
**Status:** COMPLETE (2026-07-14)

See [PROJECT_STATE_A3_COMPLETE.md](PROJECT_STATE_A3_COMPLETE.md).

## Sub-Milestones

- [x] **A3.0** Integration mode resolution (`stub` vs `live` from env)
- [x] **A3.1** Perplexity reviewer wiring with stub fallback
- [x] **A3.2** GitHub client factory + issue creation path
- [x] **A3.3** Copilot PR adapter live/stub modes
- [x] **A3.4** Webhook ingestion → sync-events queue
- [x] **A3.5** Dynamic adapter selection + task in job payload + policy YAML loading
- [x] **A3.6** Automated tests (unit + integration + e2e webhook)
- [x] **A3.7** Webhook → run projection updates

## Human-only (not code)

- [ ] Set `ACP_GITHUB_TOKEN` in `.env`
- [ ] Set `ACP_PERPLEXITY_API_KEY` in `.env`
- [ ] Configure webhook tunnel + `ACP_GITHUB_WEBHOOK_SECRET` (when testing live GitHub events)
- [ ] Confirm Copilot/agent enabled on target repo (org policy)

Ask the agent: **"What env vars do I need?"** → [docs/A3_ENV_SETUP.md](docs/A3_ENV_SETUP.md)

## Validation

```powershell
pnpm test
pnpm test:e2e
node scripts/dev.mjs
node scripts/dev-cli.mjs task submit --objective "A3 sign-off"
```
