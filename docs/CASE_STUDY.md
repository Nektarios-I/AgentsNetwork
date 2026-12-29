# Case study: Agent Control Plane

A completed experiment, written up in December 2026. The short version is in the [README](../README.md).

## The idea

One agent writes code and a second one reviews it, without a person copying text between them. Over time the goal became
narrower: an independent outer loop around agents that already loop by themselves. It runs a queue of tasks unattended,
verifies results itself, and the owner looks in once or twice a day.

## The design

| Part | Job |
|---|---|
| Adapters | Start a coding agent and read its result |
| Evidence | The real difference in the workspace and the real exit codes of the checks |
| Reviewer | A second agent that returns a structured verdict; free text is never an approval |
| Policy | Verdict and risk decide: finish, fix, or ask a person |
| Limits | Fix cycles, money and time limits, and a stop when the same problem repeats |

A run completes only if the worker succeeded, the local checks passed and the reviewer approved. If the policy needs a
person, it waits for one.

## Timeline

| When (2026) | What |
|---|---|
| May | First working slice with tests |
| July | Fix cycles, stub and live modes for the integrations, images and Helm chart; version 0.2.0 prepared |
| July to August | Further work on unattended runs, waiting and recovery |
| 24 to 25 December | Stabilisation: defects found and fixed test first; task queue; pull requests with evidence; Claude Code adapter; three live runs |
| 26 December | Ten-task comparison |
| 28 December | Closed |

The plans written at the time are in [planning/](planning/), as history.

## Defects found and fixed

A status analysis in December found that "complete" milestones did not hold up in the running system, mainly because the
tests ran in a different way from the real programs. The record with a test for each item is
[STABILISATION.md](STABILISATION.md). The most important ones:

- Policy files were silently ignored in the local stack, so a strict policy loaded as a permissive default.
- Four adapters crashed when loaded by the real Node runtime.
- The reviewer never saw the diff or the test results.
- A real reviewer answer was misread, a person's answer had no effect, and cancel did not cancel.
- A failed worker run could still complete.
- Without a reviewer key, the stand-in reviewer approved real work.
- **CI's end-to-end job passed without running any test**, until 25 December 2026. The job called a script that only
  defined functions. Every earlier green `e2e` check proved nothing.

Of the 21 items recorded, 20 are fixed. Some of them only partly in practice: the fixes for the live reviewer answer and
for cancel are not proven live, approval constraints are now refused instead of enforced, and there is still no login.
The open one is the live GitHub Copilot path, which is incomplete.

## Live evidence

- Claude Code, on the owner's plan: three small runs on 25 December in a new local repository (worker Claude Haiku 5.5,
  reviewer Claude Sonnet 5.5). One included a fix cycle whose mistake was **planted** by a script.
- **Cursor and Perplexity are not proven live** in the stabilised code. No complete live loop with them has been shown to
  work.

## The comparison

### Method

- Ten tasks on this repository, chosen and written before any run, from the same starting commit (`0947c6f`).
- Each task ran once with the agent alone and once inside ACP, with the same task text and the same four commands
  (install, typecheck, lint, unit and integration tests). Claude Code 2.1.302 with Claude Sonnet 5.5 for all work and
  all reviews.
- The agent alone was one non-interactive session with file tools and the four commands. It was told not to ask
  questions, and had no goal loop, slash commands or separate code review.
- Every run used its own copy of the repository, without the hidden tests and without a remote.
- Hidden tests, written beforehand, ran once on each result. Afterwards the project's full checks, including the
  end-to-end tests, ran on the results of all ten tasks. Task 1 was the pilot and was checked separately.
- A *missed defect* is a failing hidden test, or a new failure of the project's own tests, in work called finished.
- The logs of the agent alone and of ACP's worker show no read of the hidden tests. ACP kept no log of its reviewer.

### Results by task

Hidden tests passed, time in seconds, price at API rates. Nothing was billed: the sign-in was a subscription plan.

| Task | Agent alone | s | $ | With ACP | s | $ | How ACP ended |
|---|---|---|---|---|---|---|---|
| 1. Hide more secret values | 22 of 24 | 203 | 0.14 | 24 of 24 | 432 | 0.22 | completed |
| 2. More files that never leave the machine | 22 of 22 | 126 | 0.11 | 22 of 22 | 255 | 0.14 | completed |
| 3. Refuse unusable `limit` values | 15 of 15 | 142 | 0.25 | 15 of 15 | 215 | 0.27 | completed |
| 4. Refuse missing command line values | 19 of 19 | 131 | 0.23 | 19 of 19 | 217 | 0.22 | completed |
| 5. Remove finished tasks from the queue | 3 of 3 | 136 | 0.17 | 3 of 3, own new test fails | 235 | 0.34 | completed |
| 6. A group for cancelled runs | 1 of 1 | 134 | 0.22 | 1 of 1 | 558 | 0.72 | asked me after 5 fix cycles |
| 7. Confirm before cancel or reject | 14 of 14 | 133 | 0.18 | 14 of 14 | 190 | 0.24 | completed |
| 8. Add several tasks from a file | 11 of 11 | 452 | 0.46 | 11 of 11 | 462 | 0.51 | asked me after 3 fix cycles |
| 9. A prefix for queue names | 5 of 5 | 401 | 0.19 | 5 of 5 | 243 | 0.25 | completed |
| 10. Dependent task after a merge | 5 of 5 | 215 | 0.25 | 5 of 5 | 181 | 0.22 | completed |
| **Total** | | **2073** | **2.21** | | **2988** | **3.13** | 8 completed, 2 asked |

Times do not include waiting for me. The unfinished work of tasks 6 and 8 was scored as it stood.

### Each side's missed defect

- **Agent alone, task 1.** Its change hides harmless code, such as the property access in `password: config.password,`.
  The task said that this must stay readable.
- **ACP, task 5.** The product code is right. A new end-to-end test that ACP's worker wrote expects the answer 409 at a
  moment when the task has already finished, and fails every time. The reviewer noted that the new end-to-end tests had
  never been run, approved anyway, and ACP completed the run.

The defect that ACP avoided in task 1 was not caught by its loop: its worker happened to be right at the first attempt.

### Reviewer and fix cycles

ACP made eight fix cycles. Two were useful: a missing test in task 6 and a real lint error in task 8. In tasks 6 and 8 the
reviewer then kept asking for the removal of an empty file that ACP's own checks had created, which the worker had no
means to delete. The same file also appeared in 7 of the 10 results of the agent alone, which did not mention it.

### Five weaknesses, not fixed

1. Files created by ACP's own checks count as the worker's change. On Windows a test starts a program through the shell,
   and `=>` in its argument creates a file called `process.exit(0)`.
2. The Claude Code worker cannot delete files, so ACP repeats a request that can never be met.
3. The reviewer is not told which checks passed on the final code.
4. ACP completes a run although the review says that the new tests were never run.
5. ACP keeps no log of the reviewer's session.

## Limits of the evidence

- Ten small tasks, run once each. This can show a large difference, not a small one.
- One repository, ACP's own, and one model. The worker was mostly right at the first attempt, so a review loop had little
  to catch.
- The agent that built ACP also wrote the hidden tests.
- The end-to-end tests were outside the required checks. My permission rules also refused them for the agent alone in
  tasks 5, 6 and 8. With them included, ACP would probably have caught its defect in task 5.
- No blind review of the changes was done.
- ACP's worker had file tools only; the agent alone could run commands. That is how ACP is designed.
- The comparison was with a plain single session. It did not test the agents' built-in goal loop or code review.
- That the agent alone never asked me anything is by design: it was told not to.
- Some runs shared the machine with others, so times include waiting.
- In the first task a first run of the agent alone was discarded because it could not run its tests, and the sentence
  "run each one separately" was added to the prompt of all later runs of the agent alone. The run that counts came after
  ACP's, although odd tasks were meant to start with the agent alone.

**It does not show that review by several agents never helps.**

The tasks, hidden tests and all 20 changes are in [evaluation/](../evaluation/). The session logs are not published.

## Costs

The prices above are what the sessions reported. Tasks 2 to 10 used at most about a third of a five-hour plan window
(from 48% to 79%, including the conversation that ran them), and the first task about a tenth more. The cost of building
ACP was not measured.

## Lessons

- Run the real programs in tests, the way they run in use. Tests in a friendlier runtime hid serious defects.
- Make sure a check can fail. A green job that runs nothing is worse than no job.
- A review that says "not verified" must not count as approval.
- The tool that verifies work must not change the work.
- Compare against the simplest alternative early. This comparison came after most of the building.
