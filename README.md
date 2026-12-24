# Agent Control Plane (ACP)

ACP runs a coding agent and a separate reviewer in a loop: the agent changes the code, ACP collects the diff and test results, the reviewer judges them, and nothing risky finishes without a person.

![Run list with three completed runs and one waiting for approval](docs/images/runs-desktop.png)

*Sample tasks in stub mode. The high-risk run is waiting for a person; `invoice-rounding` went through one fix cycle.*

## Why I built it

I was copying work between a coding agent and a second model that checked it. ACP automates that hand-off and adds what the manual version lacked: written rules, evidence for each decision, and a point where a person has to say yes.

## Status

Version 0.2.0 (milestone A22), under active stabilisation. **The loop is tested end to end with stand-ins for the paid services. It has not yet been proven against the live Cursor and Perplexity services.** See [Limitations](#limitations).

## Architecture

```mermaid
flowchart LR
  CLI[CLI] --> CP
  UI[Operator UI] --> CP
  GH[GitHub webhooks] --> CP
  CP[Control plane<br/>Fastify API] --> Q[(Redis<br/>BullMQ queues and state)]
  Q --> W[Worker service]
  W --> A[Agent adapter<br/>Cursor]
  A --> E[Evidence<br/>diff, tests, checks]
  E --> R[Reviewer<br/>Perplexity]
  R --> P[Policy engine]
  P -->|fix needed| A
  P -->|risky or unclear| H[Person]
  P -->|approved| D[Completed]
```

| Folder | Contents |
|---|---|
| `apps/control-plane` | HTTP API and webhooks |
| `apps/worker` | Runs tasks, polls agents, calls the reviewer |
| `apps/acp-ui` | Local operator panel |
| `packages/contracts` | Shared schemas (Zod) |
| `packages/policy-engine`, `packages/orchestrator` | Decide what happens next |
| `packages/evidence` | Diff, test results, secret redaction |
| `packages/adapter-*` | One package per coding agent |
| `config/policies` | Review rules in YAML |
| `deploy`, `docker` | Helm chart, Kubernetes manifests, images |

## How a run works

1. You submit a task with an objective, a risk level and a policy.
2. The worker sends it to the coding agent.
3. ACP compares the workspace before and after, and runs your test command.
4. The reviewer gets the diff and test result and returns a structured verdict.
5. The policy decides: complete, send the findings back for a fix, or ask a person.
6. Every step is stored as an event, so you can see why a run ended as it did.

A failed agent run cannot be approved, and high-risk or critical tasks always need a person.

## Quick start

You need Node.js 24 or 25 and Redis. On Windows, Redis runs in WSL; Docker Compose also works. No API keys are needed: without them ACP uses stubs.

```bash
git clone https://github.com/Nektarios-I/AgentsNetwork.git
cd AgentsNetwork
node scripts/bootstrap.mjs      # installs, creates .env, runs checks
node scripts/dev.mjs            # starts Redis if needed, the API and the worker
```

In a second terminal:

```bash
node scripts/dev-cli.mjs task submit --objective "smoke test"
node scripts/dev-cli.mjs run list
pnpm -F acp-ui dev              # http://127.0.0.1:3080/stack.html
```

`node scripts/dev-down.mjs` stops it. More in [SETUP.md](SETUP.md), [DEVELOPMENT.md](DEVELOPMENT.md) and [DEPLOYMENT.md](DEPLOYMENT.md). Settings are described in [.env.example](.env.example).

## Screenshots

| Approval needed | Run detail |
|---|---|
| ![Approval form for a high-risk run](docs/images/attention-desktop.png) | ![Run detail after one fix cycle](docs/images/run-detail-desktop.png) |

<p>
  <img src="docs/images/run-waiting-mobile.png" alt="A waiting run on a phone" width="260">
  <img src="docs/images/attention-mobile.png" alt="Approval form on a phone" width="260">
</p>

## Testing

```bash
pnpm lint
pnpm typecheck
pnpm test        # unit, contract and integration tests
pnpm test:e2e    # real API, worker and throwaway Redis
pnpm smoke
```

CI runs on every pull request. The end-to-end loop test uses a real Git workspace, a real test command, real Redis and the real reviewer client. Only the coding agent and the review service are replaced.

## Limitations

- Not proven with live Cursor or Perplexity accounts.
- Cancelling asks the agent to stop and shows whether it did. GitHub Copilot cannot be stopped from ACP, and cancelling is not yet proven against live Cursor.
- Approval constraints are refused, because nothing runs after an approval.
- The daily spending limit counts an estimate for Cursor, which reports no cost. Set a limit in your provider accounts too.
- Each run gets its own Git worktree and branch. This separates changes but is not a sandbox: agents can use the shell and the network.
- Some GitHub webhook cases are incomplete.
- Only the Cursor adapter is supported. Aider, Claude Code, Continue, Copilot and Gemini CLI are experimental.
- The API and UI have no login. Keep them on your own machine.
- The task queue, the pull requests it opens and the review by a fresh Cursor agent are tested with stand-ins only.
- Agents can change files that acceptance commands run, unless you list them as protected.

[docs/STABILISATION.md](docs/STABILISATION.md) lists every known defect, its status and its test.

## How it was made

I set the goals, rules and priorities, and reviewed the results. Most of the code was written with AI coding agents (GitHub Copilot, Cursor and Claude) working under my direction. The milestone plans they worked from are kept in [docs/planning](docs/planning/README.md).

## License

[MIT](LICENSE) for the code in this repository. Dependencies keep their own licences; the optional `@cursor/sdk` package is proprietary to its publisher and is installed from npm, not included here.
