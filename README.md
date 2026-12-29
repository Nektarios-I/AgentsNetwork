<div align="center">

# Agent Control Plane

**One AI agent writes the code. A second one reviews it. Policy decides, and a person signs off on anything risky.**

<a href="https://github.com/Nektarios-I/AgentsNetwork/actions/workflows/ci.yml"><img alt="CI status" src="https://github.com/Nektarios-I/AgentsNetwork/actions/workflows/ci.yml/badge.svg?branch=main"></a>
<img alt="TypeScript: Node 24+" src="https://img.shields.io/badge/TypeScript-Node%2024%2B-3178C6?style=flat-square&logo=typescript&logoColor=white">
<img alt="license: MIT" src="https://img.shields.io/badge/license-MIT-1a7f37?style=flat-square">

[Quick start](#quick-start) · [How it works](#how-it-works) · [Status](#status) · [Docs](docs/architecture.md)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-dark.svg">
  <img alt="A task goes through a queue to a coding agent. Evidence goes to a reviewer, and the policy engine completes the run, returns it for a fix, or asks a person." src="docs/images/architecture-light.svg" width="100%">
</picture>

## Why

Coding agents say "done" when they are not. ACP does not take the agent's word for it: it compares the workspace before and after, runs your tests itself, and gives that evidence to a separate reviewer.

- **Evidence, not claims.** Every decision rests on the real diff and the real test result.
- **Automatic fix cycles.** Review findings go back to the agent until the work passes or needs a person.
- **Human approval built in.** High-risk and critical tasks always wait for a person. A failed run can never be approved.
- **Full history.** Every step is stored as an event, so you can see why a run ended the way it did.

![A high-risk run waiting for a person's decision](docs/images/attention-desktop.png)

## Quick start

Needs Node.js 24 or 25 and Redis (WSL or Docker on Windows). No API keys: without them, ACP uses built-in stand-ins.

```bash
git clone https://github.com/Nektarios-I/AgentsNetwork.git
cd AgentsNetwork
node scripts/bootstrap.mjs      # install, create .env, run checks
node scripts/dev.mjs            # start the API and worker
```

Then, in a second terminal:

```bash
node scripts/dev-cli.mjs task submit --objective "smoke test"
node scripts/dev-cli.mjs run list
pnpm -F acp-ui dev              # http://127.0.0.1:3080/stack.html
```

Stop everything with `node scripts/dev-down.mjs`. Details: [setup](SETUP.md) · [development](DEVELOPMENT.md) · [deployment](DEPLOYMENT.md).

## How it works

| Part | Job |
|---|---|
| [`apps/control-plane`](apps/control-plane) | HTTP API and GitHub webhooks |
| [`apps/worker`](apps/worker) | Runs the loop: agent, evidence, review, decision |
| [`apps/acp-ui`](apps/acp-ui) | Local operator panel |
| [`packages/policy-engine`](packages/policy-engine) | Turns verdict and risk into the next step |
| [`packages/evidence`](packages/evidence) | Collects diffs and test results, redacts secrets |
| [`packages/contracts`](packages/contracts) | Shared Zod schemas |
| [`config/policies`](config/policies) | Review rules in YAML |

## Risk decides how much freedom an agent gets

Every task has a risk level. The [default policy](config/policies/default-review-policy.yaml) turns it into rules:

| Risk | Can finish on its own | Automatic fix attempts |
|---|:---:|:---:|
| Low | Yes | 5 |
| Medium | Yes | 3 |
| High | No, a person approves | 2 |
| Critical | No, a person approves | 1 |

A [strict policy](config/policies/strict-review-policy.yaml) for sensitive repositories asks for approval at every level. Policies are plain YAML, so changing the rules needs no code.

## Knowing when to stop

Two agents can argue forever. ACP limits that in four ways:

- **Tests come first.** If the local checks fail, the work goes straight back to the agent and no review is paid for.
- **No going in circles.** When the reviewer raises the same blocking problem twice in a row, the run stops making automatic attempts.
- **Optional budget.** Reviews, requests and context size can be capped per run. When the cap is reached, a person decides.
- **Clear answers only.** The reviewer must return a structured verdict: approve, approve with notes, request changes, not enough evidence, reject or escalate. Free text is not accepted as approval.

## How it is tested

Every push runs type checks, linting, unit and integration tests, an end-to-end suite against real Redis, and a Docker build. The end-to-end tests cover the review loop, approvals that expire, and long runs that wait for a person.

## Status

Version 0.2.0 (milestone A22), under active development. The full loop is tested end to end with a real Git workspace, real tests and real Redis, but with stand-ins for the coding agent and the review service. **Live, only Claude Code is proven, in three small runs. Cursor and Perplexity are not.**

- Claude Code has completed three small live runs in a throwaway project. Cursor has not completed one yet. The other adapters are experimental.
- Claude Code uses your claude.ai plan and has file tools only: ACP runs the tests. See the [setup](docs/CLAUDE_CODE_SETUP.md).
- Cancelling asks the agent to stop and shows whether it did. This is not yet proven with live Cursor, and GitHub Copilot cannot be stopped from ACP.
- Approval constraints are refused, because nothing runs after an approval.
- The daily spending limit counts an estimate for Cursor, which reports no cost. Set a limit in your provider accounts too.
- Each run gets its own Git worktree and branch. This separates changes but is not a sandbox: agents can use the shell and the network.
- The pull requests that ACP opens and the review by a fresh Cursor agent are tested with stand-ins only.
- Agents can change files that acceptance commands run, unless you list them as protected.
- The API and panel refuse requests from other websites but have no login, so keep them on your own machine.

Known defects are tracked openly in [docs/STABILISATION.md](docs/STABILISATION.md).

## License

[MIT](LICENSE). Designed and directed by [Nektarios Ioannou](https://github.com/Nektarios-I); most of the code was written with AI coding agents.
