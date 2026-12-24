# Stabilisation log

Tracks the work that takes ACP to a first stable local version. It is written so
that work can resume in a new session. IDs come from the December 2026 status
analysis (C = critical, H = high).

**Status values:** `open`, `fixed` (a test that failed before now passes),
`partly fixed`, `not a defect`.

## How to resume

1. Find the first phase below that is not done and check out its branch.
2. Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm test:e2e`.
   E2E starts its own throwaway Redis, ignores `.env` and uses stubs only.
3. For each open ID, write the failing test first.

## Phases

| Phase | Branch | State |
|---|---|---|
| 1 Baseline | `stabilise/phase-1-baseline` | done; pull request 6, CI green |
| 2 Runtime matches tests | `stabilise/phase-2-runtime` | done; pull request 7 |
| 3 Real review | `stabilise/phase-3-review` | done; see its pull request for CI |
| 4 Real control | `stabilise/phase-4-control` | open |
| 5 Reliability | `stabilise/phase-5-reliability` | open |
| 6 Operator UI | `stabilise/phase-6-ui` | open |
| Live proof | | needs the owner's repository and spending limit |
| 7 Professional repository | `stabilise/phase-7-repository` | open |

## Defects

| ID | Defect | Status | Test | Evidence |
|---|---|---|---|---|
| C1 | Policy files silently ignored in the local stack | fixed | `tests/runtime/node-runtime.test.ts`, `tests/e2e/runtime-parity.e2e.ts` | From `apps/worker`, strict policy loaded as the permissive default; now the real stack records id, file and digest, and a misspelled name returns 400 |
| C2 | Four adapters crash under Node type stripping | fixed | same two files | `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` before; `erasableSyntaxOnly` now makes the compiler reject it |
| C3 | Live reviewer answers misread | fixed; not proven live | `tests/integration/perplexity-reviewer.test.ts`, `completion-gate.test.ts`, `tests/e2e/review-loop.e2e.ts` | Any text answer became `escalate`, and high severity blocked the fix loop. Tested against a local server only |
| C4 | Reviewer never sees diff or tests | fixed | `tests/integration/workspace-evidence.test.ts`, `tests/e2e/review-loop.e2e.ts` | The prompt held a status line only; it now holds the diff and test result, and the level reaches `strong` |
| C5 | Human answers have no effect | open | | |
| C6 | Cancel does not cancel | open | | |
| C7 | Failed worker run can complete | fixed | `completion-gate.test.ts`, both E2E files | An approval completed a run with a failed worker; now the run fails before any test or review |
| H1 | Webhook can revive a finished run | open | | |
| H2 | Merged PR queues no work | open | | |
| H3 | Default policy needs GitHub checks; late checks ignored | fixed | `tests/integration/late-github-checks.test.ts`, `tests/e2e/runtime-parity.e2e.ts` | Runs asked a human at once; now they wait and resume when the check arrives, without a second review |
| H4 | Budget limits, exhaustion action and duplicate detection | open | | |
| H5 | CRLF checkout breaks E2E on Windows | fixed | `tests/integration/redis-local-parse.test.ts` | Failed with `SyntaxError: Invalid or unexpected token` before `.gitattributes`; the test now imports the real function |
| H6 | Approval constraints not enforced | open | | |
| H7 | Tests judged by words such as "error" | fixed | `completion-gate.test.ts` | "0 failed" counted as a failure; only the exit code decides now |
| H8 | Live Copilot path incomplete | open | | Adapter stays experimental |
| H9 | Follow-up reviewed before the fix exists | fixed | `tests/e2e/review-loop.e2e.ts` | The first attempt's result was reused for the second; it is now cleared, and a running follow-up is polled |
| H10 | Waiting runs lose their task | open | | |
| H11 | Lost updates; job queued before the run is saved | open | | |
| H12 | No retries or backoff | open | | |
| H13 | Network exposure and webhook signatures | partly fixed | `tests/integration/redis-local-parse.test.ts` | Redis part done: loopback only, protected mode on. Remaining: service binding, raw-body signatures, Ingress |

## Decisions and notes

- **Redis:** WSL relays `127.0.0.1` to Windows, so no wider listener or password is
  needed. The helper no longer edits `/etc/redis/redis.conf` or adds a Windows port proxy.
- **Environment order:** the shell now wins over the Redis override file, which wins
  over `.env`. Before, `.env` won, so an "isolated" stack could still use the
  developer's Redis.
- **Toolchain:** Node 25 (`.node-version`) and pnpm 10.12.4 locally, in CI and in Docker.
  Node 25 is not a long-term support release; moving to an LTS version is worth
  considering later.
- **Default policy:** the CLI and UI now default to `local-dev-policy` and `cursor-agent`.
- **Policy files are strict:** an unknown or misspelled setting is an error. The settings
  `requireChangeSummary` and `requireWorkerSummary` were removed because nothing read them.
- **`ACP_CONFIG_DIR`** overrides the config folder. Relative paths start at the project root.
- **Found on the way:** real GitHub check events could never be matched to a run, because
  only issue text was searched. Pull requests are now linked to runs in Redis.
- **Known limit:** the command-line adapters (Aider, Claude Code, Gemini CLI, Continue) keep
  their run records in memory, so a second evaluation of the same run cannot read them. They
  stay experimental.
- **Perplexity API:** its documentation says support for Sonar chat completions ended on
  27 September 2026. The reviewer now uses the Agent API (`/v1/agent`) without tools, so no
  code goes to a web search. This is untested against the live service.
- **Diffs** are taken between two Git snapshots of the workspace, before and after the worker.
  Older uncommitted work is left out, and the user's index is not touched. A live local
  worker therefore needs `ACP_CURSOR_WORKSPACE` to point to a Git repository.
- **Tests** run with `ACP_TEST_COMMAND`, which only the operator sets. Without it a live
  local run asks a person instead of completing. ACP's keys are removed from its environment.
- **Diff limits:** 60,000 characters reach the reviewer. If a diff is longer, an approval
  still needs a person.
- **Tests changed with the behaviour:** one test expected failure from the words
  "npm ERR!" (H7), one expected a stub worker to stay "running" for ever (C7).
- **Known limits:** redaction is best effort. Two runs in the same workspace at the same time
  would mix their diffs. Cursor's cloud runtime and Copilot give the reviewer no diff, so
  those runs always end with a person.
