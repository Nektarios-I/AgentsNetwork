# Agent Control Plane

**An outer loop around coding agents: one agent writes, ACP runs the tests, a second agent reviews, and a person decides what is risky.**

> **Status: Completed experiment. Not actively maintained.**
> Version 0.3.0, the final release (milestones up to A22, then stabilisation).

[Result](#the-result) · [Why I stopped](#why-i-stopped) · [How it works](#how-it-works) · [Quick start](#quick-start) · [What to use instead](#what-to-use-instead) · [Case study](docs/CASE_STUDY.md)

## The result

I gave ten small tasks on this repository to a coding agent alone and to the same agent inside ACP (December 2026).
ACP did not do better.

| | Agent alone | With ACP |
|---|---|---|
| Missed defects in work called finished | 1 | 1 |
| False alarms from a reviewer | no reviewer | in 2 tasks |
| Times it needed me | 0 (told not to ask) | 2 |
| Total time | 35 min | 50 min |
| Cost at API rates (nothing was billed) | $2.21 | $3.13 |
| Model, for work and review | Claude Sonnet 5.5 | Claude Sonnet 5.5 |

"Agent alone" was one non-interactive session, without a goal loop or a separate code review. Ten tasks, one run each, in
ACP's own repository, with one model. This cannot show a small difference, and it does not
show that review by several agents never helps. The [case study](docs/CASE_STUDY.md) has the method, every task and the
limits; [evaluation/](evaluation/) has the tasks, hidden tests and all 20 changes.

## Why I built it

I was copying text between two agents: the output of the one that wrote code into the one that reviewed it, and the
findings back again. I wanted them to exchange work without me, and to stop and ask me only when it mattered.

## Why I stopped

- **Current agents do much of this themselves** (as of December 2026). Claude Code has a
  [goal loop](https://code.claude.com/docs/en/goal), [worktrees](https://code.claude.com/docs/en/worktrees),
  [code review in its own context window](https://code.claude.com/docs/en/code-review-local),
  [pull request auto-fix](https://code.claude.com/docs/en/claude-code-on-the-web) and a
  [spending limit](https://code.claude.com/docs/en/cli-reference) for non-interactive runs. Codex has
  [goals](https://learn.chatgpt.com/docs/long-running-work).
- **In my test ACP was not more correct.** It took longer, cost more and stopped twice to ask me because of its own
  weaknesses.
- **Similar tools already exist.** The descriptions are each project's own; I have not tested them.

  | Tool | What its README says |
  |---|---|
  | [Orca](https://github.com/stablyai/orca) | Orchestrator: many agent CLIs side by side, failing checks and review comments sent back to an agent |
  | [Agent Orchestrator](https://github.com/OrchestratorInc/agent-orchestrator) | Orchestrator: fleets of agents from task to merged pull request, with an optional reviewer agent |
  | [parallel-code](https://github.com/johannesjo/parallel-code) | Orchestrator: agents from any vendor in worktrees, with a second-opinion review by another model |
  | [no_human](https://github.com/no-human-ai/no_human) | Verification gate: a different model in a fresh session tries to refute "done", and tests are checked for tampering |
  | [Software Factory](https://github.com/agentrail-co/software-factory) | Verification gate: re-checks each pull request in an isolated container, with a human approval of the exact commit |
  | [coding-agent-test-gate](https://github.com/phanes-ads/coding-agent-test-gate) | Verification gate: a stop hook and CI check that require a test run on the exact code and show changed tests |

- **Vendors add these features faster than I can maintain my own.** That is my judgement, not a measurement.

## What is still true

An agent that checks its own work is not independent proof. In the comparison, agents reported work as finished while
some new tests had never run. Acceptance tests that the agent cannot edit, run outside its session, are still useful.
[templates/agent-gate](templates/agent-gate/) is a small CI workflow that does this.

## When something like ACP might still be worth it

These are **untested ideas**, not results:

- agents from several vendors under one policy and one audit trail,
- private or local models that no hosted tool can reach,
- weak, cheap models that need more correction than the strong model I tested.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-dark.svg">
  <img alt="A task goes through a queue to a coding agent. Evidence goes to a reviewer, and the policy engine completes the run, returns it for a fix, or asks a person." src="docs/images/architecture-light.svg" width="100%">
</picture>

ACP takes the difference between the workspace before and after the agent, runs your commands itself, and gives both to a
separate reviewer. A [policy](config/policies/local-dev-policy.yaml) turns the verdict and the task's risk into the next
step: finish, ask for a fix, or ask a person. With the shipped policies, a task you mark high or critical waits for a
person. A failed run cannot be approved.

## Screenshots

These show the local operator panel with demonstration data from stand-ins, not from a live agent.

![A high-risk run waiting for a person's decision](docs/images/attention-desktop.png)

![The list of runs](docs/images/runs-desktop.png)

![One run with its history](docs/images/run-detail-desktop.png)

## Quick start

Needs Node.js 24 or 25, Git, and Redis (WSL or Docker on Windows). No API keys: without them, ACP uses built-in
stand-ins, so nothing is billed and no real agent runs.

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
node scripts/resolve-pnpm.mjs run dev:ui      # http://127.0.0.1:3080/stack.html
```

If port 3000 is already in use, set `ACP_HTTP_PORT` to a free one in `.env` before you start.

Stop the panel with Ctrl+C and the rest with `node scripts/dev-down.mjs`. More: [setup](SETUP.md) ·
[Claude Code on your own plan](docs/CLAUDE_CODE_SETUP.md).

## Architecture

| Part | Job |
|---|---|
| [`apps/control-plane`](apps/control-plane) | HTTP API, task queue and GitHub webhooks |
| [`apps/worker`](apps/worker) | Runs the loop: agent, evidence, review, decision |
| [`apps/acp-ui`](apps/acp-ui) | Local operator panel |
| [`packages/policy-engine`](packages/policy-engine) | Turns verdict and risk into the next step |
| [`packages/evidence`](packages/evidence) | Collects diffs and test results, redacts secrets |
| [`packages/contracts`](packages/contracts) | Shared Zod schemas |
| [`config/policies`](config/policies) | Review rules in YAML |

More: [architecture](docs/architecture.md) · [documentation index](docs/README.md).

## Limits

- **Live, only Claude Code is proven**, in three small runs and the comparison. The current code is not proven live with
  Cursor or Perplexity. The other adapters are experimental.
- The pull requests that ACP opens and the review by a fresh Cursor agent are tested with stand-ins only.
- Five weaknesses found by the comparison are **not fixed**; see the [case study](docs/CASE_STUDY.md#five-weaknesses-not-fixed).
- A Git worktree per run separates changes. It is not a sandbox.
- The API and panel have no login. Keep them on your own machine.
- The daily spending limit partly counts estimates, and counts Claude Code calls on a plan as $0. Set limits in your
  provider accounts too.

## What to use instead

- **One agent, one task:** your agent's own goal loop and code review, plus acceptance tests it cannot edit
  ([templates/agent-gate](templates/agent-gate/)).
- **Many agents in parallel:** one of the orchestrators above, after trying it on your own work.
- **Independent verification:** branch protection with required checks, or one of the gates above.

## How it was made

I designed and directed the project. Most of the code, tests and documentation were written with AI coding agents. The
agent that built ACP also wrote the hidden tests of the comparison.

## License

[MIT](LICENSE). [Nektarios Ioannou](https://github.com/Nektarios-I).
