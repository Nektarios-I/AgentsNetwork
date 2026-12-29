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

The owner changed the order on 24 December 2026: prove the loop live before the full UI. ACP is now meant as an independent outer loop around agents that
already loop by themselves: it runs a task queue unattended, verifies results itself, and
the owner checks in once or twice a day.

| Part | Branch | State |
|---|---|---|
| Phases 1 to 3: baseline, runtime, real review | | on `main`; reviewed as pull requests 6 to 8 of the private archive |
| A: C5, C6, H1, H6, no duplicate submissions | `section-a-control` | done; see its pull request for CI |
| B: H4 and daily limit, H10, H11, H12, run time limit, stop after repeated failures, one worktree and branch per run | `section-b-unattended` | done; stacked on section A |
| C: task queue, parking, pull requests with evidence, check-in summary, configurable reviewer | `section-c-outer-loop` | done with stand-ins, not proven live; stacked on section B |
| D: three live runs | `claude-code-live` | done with Claude Code on the owner's plan; the mistake in the fix cycle was planted. Cursor and Perplexity are not proven live |
| Free hardening: H2, rest of H13, safe text in the UI | `section-d-free-hardening` | done; stacked on section C |
| Claude Code as worker and reviewer, on the owner's plan | `claude-code-live` | done, proven in three small live runs; stacked on the hardening branch |
| E: ten tasks, agent alone against ACP | | done, 26 December 2026: no advantage in correctness, more time; see below |
| Full UI | | only after the owner has seen E |

## Defects

| ID | Defect | Status | Test | Evidence |
|---|---|---|---|---|
| C1 | Policy files silently ignored in the local stack | fixed | `tests/runtime/node-runtime.test.ts`, `tests/e2e/runtime-parity.e2e.ts` | From `apps/worker`, strict policy loaded as the permissive default; now the real stack records id, file and digest, and a misspelled name returns 400 |
| C2 | Four adapters crash under Node type stripping | fixed | same two files | `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` before; `erasableSyntaxOnly` now makes the compiler reject it |
| C3 | Live reviewer answers misread | fixed; not proven live | `tests/integration/perplexity-reviewer.test.ts`, `completion-gate.test.ts`, `tests/e2e/review-loop.e2e.ts` | Any text answer became `escalate`, and high severity blocked the fix loop. Tested against a local server only |
| C4 | Reviewer never sees diff or tests | fixed | `tests/integration/workspace-evidence.test.ts`, `tests/e2e/review-loop.e2e.ts` | The prompt held a status line only; it now holds the diff and test result, and the level reaches `strong` |
| C5 | Human answers have no effect | fixed | `tests/e2e/control-answers.e2e.ts` | The answer never reached worker or reviewer, and "Cancel" queued more work; both prompts now hold question and answer |
| C6 | Cancel does not cancel | fixed; not proven live | `tests/e2e/control-cancel.e2e.ts`, `cursor-run-control.test.ts`, `tests/integration/adapter-cancel.test.ts` | No code called `cancel()`, polling went on, and a late approval completed a cancelled run |
| C7 | Failed worker run can complete | fixed | `completion-gate.test.ts`, both E2E files | An approval completed a run with a failed worker; now the run fails before any test or review |
| H1 | Webhook can revive a finished run | fixed | `tests/e2e/control-runs.e2e.ts` | A pull request event set a completed run to `running`; the run store now refuses every illegal change |
| H2 | Merged PR queues no work | fixed | `tests/e2e/exposure.e2e.ts` | The run only went on at the next status poll, or not at all if polling had ended; it is now evaluated at once, and once only |
| H3 | Default policy needs GitHub checks; late checks ignored | fixed | `tests/integration/late-github-checks.test.ts`, `tests/e2e/runtime-parity.e2e.ts` | Runs asked a human at once; now they wait and resume when the check arrives, without a second review |
| H4 | Budget limits, exhaustion action and duplicate detection | fixed | `tests/e2e/limits.e2e.ts`, `budget-policy.test.ts` | A limit of 1 allowed no review and `escalate` was ignored; worker calls were never counted. Limits are now checked before every worker and reviewer call, and a daily limit covers all runs |
| H5 | CRLF checkout breaks E2E on Windows | fixed | `tests/integration/redis-local-parse.test.ts` | Failed with `SyntaxError: Invalid or unexpected token` before `.gitattributes`; the test now imports the real function |
| H6 | Approval constraints not enforced | fixed by refusal | `tests/e2e/control-runs.e2e.ts` | They were stored and ignored; now a 400 explains why and suggests `request_changes` |
| H7 | Tests judged by words such as "error" | fixed | `completion-gate.test.ts` | "0 failed" counted as a failure; only the exit code decides now |
| H8 | Live Copilot path incomplete | open | | Adapter stays experimental |
| H9 | Follow-up reviewed before the fix exists | fixed | `tests/e2e/review-loop.e2e.ts` | The first attempt's result was reused for the second; it is now cleared, and a running follow-up is polled |
| H10 | Waiting runs lose their task | fixed | `tests/e2e/recovery.e2e.ts` | After a restart a Cursor webhook could not resume its run; the task now comes from the saved run |
| H11 | Lost updates; job queued before the run is saved | fixed | `tests/e2e/recovery.e2e.ts`, `control-cancel.e2e.ts` | Atomic saves came with section A. A run whose job was lost stayed there for ever; the worker now looks for such runs every 30 seconds |
| H12 | No retries or backoff | fixed | `tests/e2e/recovery.e2e.ts` | One 503 of the reviewer led to a question; now three attempts with growing delay. Submissions and fix requests are never repeated |
| H13 | Network exposure and webhook signatures | fixed, except that there is no login | `tests/e2e/exposure.e2e.ts`, `tests/integration/a10-container-deploy.test.ts`, `redis-local-parse.test.ts` | Correctly signed webhooks got 401 when their JSON was formatted differently. Signatures now cover the original bytes, other websites get 403, container ports are local, and no Ingress is created by default. Approver names are still what the caller says |
| N1 | Without a reviewer key, the stub reviewer approved real work | fixed | `tests/e2e/reviewer.e2e.ts` | Found in section C: a live run completed on the stub's approval. It now asks the owner and names the missing setting |

## Section C

| Part | Test |
|---|---|
| Queue: order, dependencies, parking, one start per task, only local requests | `tests/e2e/queue.e2e.ts` |
| Acceptance commands and protected files; check-in | `tests/e2e/acceptance.e2e.ts` |
| Pull request with evidence, retries, stacking, refusals | `tests/e2e/pull-request.e2e.ts` |
| Reviewer choice | `tests/e2e/reviewer.e2e.ts`, `fresh-agent.test.ts` |
| CLI and page | `tests/integration/dev-cli-queue.test.ts`, `apps/acp-ui/tests/check-in.test.ts`; the page was also checked by hand in a browser with a stub stack |

## Claude Code

| Part | Test |
|---|---|
| Permissions, clean environment, sign-in, plan limit, extra usage, cancel, time limit, restart, usage | `packages/adapter-claude-code/src/__tests__/claude-code.test.ts` |
| Fix cycle, answers, cancel, plan pause and review in the real loop | `tests/e2e/claude-code.e2e.ts` |

- **Checked by hand** on 25 December 2026 with the real `claude` 2.1.302, a local stand-in for the API, a dummy key and
  an empty settings folder, so without an account: file tools worked inside the run's folder; the shell, other
  folders, `.git` and `.claude` were refused; resuming kept the context; the reviewer had no write tool and gave a
  structured verdict; a session with an API key was ended.
- **Permissions:** `--restricted` with `dontAsk` and named file tools. Claude has no shell, because a test command runs
  code that Claude can change, which would undo every other limit. ACP runs the tests and sends back the failures.
- **Billing:** ACP removes all Anthropic and Claude variables from the command's environment, requires a claude.ai
  sign-in, and ends a session that reports an API key. Whether usage credits (paid extra usage) are turned on is only reported near the
  limit, so turn them off on claude.ai to be sure that nothing is billed.
- **Money limits** count Claude Code as $0. The number of calls and the tokens still count towards a run's budget. The
  usage record notes what the API would have charged.
- **Plan limit:** the run pauses until the reset time, and no other Claude Code call starts meanwhile. Without a known reset
  time ACP tries again after 30 minutes. The run's time limit starts anew after the pause.
- **Restart:** a separate small process runs the command and reports through files, so a restart of ACP's worker does not
  end the work. If that process is lost too, ACP continues the session, at most twice per request.
- **Test changed with the behaviour:** `a16-async-scaffold-checks.test.ts` checks `ACP_SCAFFOLD_CLI_ASYNC=false` with
  Aider instead of Claude Code, which now always runs in the background.
- **The reviewer** does not load `CLAUDE.md`, because the worker could have written instructions for it there.

### Live runs, 25 December 2026

In a new local repository without a GitHub address. The worker used Claude Haiku 5.5, the reviewer Claude Sonnet 5.5.
Every session reported that no API key was used.

| Run | Task | Result |
|---|---|---|
| 1 | One small function | approved at the first attempt, 52 seconds |
| 2 | Two functions with exact arithmetic and ambiguous input | approved at the first attempt, about 2 minutes |
| 3 | One function; ACP's worker was killed while Claude worked | request_changes, fix in the same session, approval; 104 seconds |

- **The mistake in run 3 was planted.** After Claude's first attempt, a script replaced its code and tests with a flawed
  version that passed its own tests. The review, the fix and the approval were real. The reviewer named the floating-point
  arithmetic, the wrong rounding and the missing validation. It also noticed that Claude's report did not match the
  files, which made this one easier to catch than a real mistake.
- **Checked afterwards** without ACP: the results of runs 2 and 3 were right, for run 3 with 200,000 random amounts.

| Problem | Status |
|---|---|
| The usage of a review lost its cached tokens and said that the reviewer reported none | fixed, `claude-code.e2e.ts` |
| Less than a cent at API prices was noted as $0.00 | fixed, `claude-code.test.ts` |
| A real session reports possible extra usage in `overageStatus`, which is not documented and which ACP did not read | fixed, `claude-code.test.ts` |
| ACP asks for a worker's result at most 120 times, about 59 minutes. With a longer `ACP_RUN_TIME_LIMIT_MS` the run fails while Claude still works | open; set `ACP_ADAPTER_POLL_MAX_ATTEMPTS` as well |
| ACP looks for the result only every 30 seconds after a while, so a finished run can wait that long | open, small |
| The check-in repeats the whole task text, which is long for real tasks | open, small |

### Ten tasks, Claude alone against ACP, 26 December 2026

Same starting commit, tasks and commands; Claude Sonnet 5.5 for all work and reviews. One run per task and side.

| | Claude alone | ACP |
|---|---|---|
| Missed defects in work called finished | 1 | 1 (a new end-to-end test that fails) |
| False alarms | none possible | in 2 runs |
| Questions to the owner | 0 | 2, both caused by ACP |
| Time | 2073 s | 2988 s |
| Price at API rates, not billed | $2.21 | $3.13 |

ACP was not better here. The defect that only Claude alone made was not caught by ACP's loop; ACP's worker did not make
it. Two of ACP's eight fix cycles were useful. Ten small tasks in this repository cannot prove a small difference.
The hidden tests were written by the author of ACP's code, and the owner has not checked the changes blindly.

| Weakness found | Status |
|---|---|
| Files created by ACP's own checks count as the worker's change. On Windows a test starts a program through the shell, and `=>` creates the file `process.exit(0)` | open |
| Claude Code as worker cannot delete files, so ACP repeats a fix that can never be done | open |
| The reviewer does not see which checks passed on the final code | open |
| ACP completes a run although the review says that the new tests were never run | open |
| ACP keeps no log of the reviewer's session | open |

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
- **Known limit:** the command-line adapters Aider, Gemini CLI and Continue keep
  their run records in memory, so a second evaluation of the same run cannot read them. They
  stay experimental.
- **Perplexity API:** its documentation says support for Sonar chat completions ended on
  27 September 2026. The reviewer now uses the Agent API (`/v1/agent`) without tools, so no
  code goes to a web search. This is untested against the live service.
- **Diffs** are taken between two Git snapshots of the workspace, before and after the worker.
  The user's index is not touched. A live local
  worker therefore needs `ACP_CURSOR_WORKSPACE` to point to a Git repository.
- **Tests** run with `ACP_TEST_COMMAND`, which only the operator sets. Without it a live
  local run asks a person instead of completing. ACP's keys are removed from its environment.
- **Diff limits:** 60,000 characters reach the reviewer. If a diff is longer, an approval
  still needs a person.
- **Tests changed with the behaviour:** one test expected failure from the words
  "npm ERR!" (H7), one expected a stub worker to stay "running" for ever (C7).
- **Known limits:** redaction is best effort. Cursor's cloud runtime and Copilot give the reviewer no diff, so
  those runs always end with a person.
- **Answers:** text alone goes to the worker as a new instruction. An option can also mean
  "test and review again" or "cancel". No answer skips the completion rule. An answer allows
  a new series of fix cycles; if the same question comes up again, the run fails and says so.
- **Constraints** cannot be enforced, because an approval completes the run and nothing runs
  afterwards. The schema still accepts them, so that old records stay readable.
- **Repeated jobs:** ACP saves a mark before it submits work or sends a fix request. If it was
  interrupted in between, it cannot know whether the worker started, so the run fails and
  only an explicit resume submits again. Resume reuses submitted work unless that work failed.
- **Cancel:** ACP asks the provider to stop and shows whether it did. Copilot cannot be
  stopped from ACP. The command-line adapters can only be stopped while the same worker
  process still knows them.
- **Cursor local runs** live inside the worker process. The adapter closed the agent right
  after starting it, which by Cursor's documentation can end the run. It now stays open until
  the run finishes. Restarting the worker therefore still loses a local run in progress.
- **Worktrees:** every live local run gets the folder `.acp-worktrees/<repository>/<run>` next to
  the repository and the branch `acp/<run>`, starting at the task's `ref` or the last commit.
  Uncommitted work is not included. `ACP_SETUP_COMMAND` installs what ignored folders would hold.
  When the run ends, the reviewed change becomes one commit on that branch and the folder is
  removed. A failed run keeps its folder for a resume. This separates changes; it is not a
  sandbox, because the agent can still use the shell and the network.
- **Files that may hold secrets** (such as `.env`) are never committed. The run lists them.
- **Daily limit** (`ACP_DAILY_LIMIT_USD`, default 5): money is reserved before each call and
  corrected when the provider reports the cost. Cursor reports tokens but no cost, so the
  worker's share is an **estimate** the owner sets. It is not a hard cap on the real bill: also
  set a limit in the Cursor and Perplexity accounts. Runs over the limit continue the next day.
- **Budget per run:** a fix is requested only if the budget also covers its review. When the
  user answers a review question with "revise", that one fix is sent without this check; the
  daily limit still applies.
- **Time limit** (`ACP_RUN_TIME_LIMIT_MS`, default one hour): waiting for a person or for the
  daily limit does not count. It also ends local Cursor runs that a worker restart has lost.
- **No progress:** the run asks when the same findings or test failures repeat, or when fixes
  leave the change as it was, however the reviewer words it.
- **Lost runs** continue by themselves for seven days only. Older unfinished runs stay as they are,
  because restarting them could cost money that nobody asked for.
- **Tests and Redis:** five tests passed an in-memory stand-in to BullMQ, which then used the
  default Redis of the machine. Queues now refuse anything but a real connection.
- **Review after a crash:** if ACP stops during a paid review, the review is made again.
- **Acceptance commands** are stored with the task before the worker starts, and ACP runs them
  after it. The worker cannot change the commands, but it can change files they run, such as a
  test or `package.json`. List those as protected paths: a change there fails the task's checks.
- **Dependent tasks** wait until the first one is finished and start from its result. Their pull
  request goes to the first one's branch, so merge the first one before the second.
- **Pull requests:** the branch is pushed only if a remote of the workspace is the target
  repository and the task started from a commit that is already on GitHub. Otherwise the push
  would publish the owner's local commits. ACP has no code that merges. Known limit: if the first
  pull request was merged and its branch deleted before a dependent task ends, the second one
  cannot be opened by ACP; its branch stays and the check-in says so.
- **Fresh-context review** (`ACP_REVIEWER=cursor`): the agent gets a throwaway copy, no project or
  user settings and Cursor's sandbox. The sandbox limits shell commands; it can still read other
  files of the machine. SDK 1.0.24 cannot restrict an agent to reading. Untested against Cursor.
- **Other websites:** the API and the UI refuse requests with a foreign Host or Origin, except
  signed webhooks, `/health`, `/ready` and `/metrics`. This is not a login: any program on the
  machine can still use them.
- **Text of agents** is escaped on the attention, runs and run pages (`pages-escape.test.ts` runs the
  pages' own scripts). The other pages show only local configuration.
- **Deployment files:** the Helm chart was changed but not rendered, because Helm is not installed here.
- **Tests changed with the behaviour in section B:** `review-loop.e2e.ts` lets its stand-in
  worker edit the run's folder instead of the shared one, and one test in
  `control-runs.e2e.ts` fails every delivery of a job, because single failures are now retried.
- **CI ran no end-to-end tests until 25 December 2026.** The job called a script that only defined
  functions, so it passed without doing anything. Earlier green `e2e` checks prove nothing.
  `run-pnpm.test.ts` guards the script.
