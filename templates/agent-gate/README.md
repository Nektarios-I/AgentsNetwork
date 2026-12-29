# agent-gate

A small check for work done by coding agents. A change passes only if

1. it does not alter protected files, and
2. the acceptance tests **of the base branch** pass against it.

The agent can write any tests it likes, but it cannot change the ones that decide. One script, no dependencies.

**Status:** not maintained. The script is tested in this repository
([agent-gate.test.ts](../../tests/integration/agent-gate.test.ts)). The two workflows have **not been run on GitHub**;
try them with a deliberately bad pull request before you rely on them.

## Set up

1. Copy `gate.mjs` and `config.json` to `.agent-gate/` in your repository.
2. Copy both `.yml` files to `.github/workflows/`.
3. Write acceptance tests in `acceptance/`, and set `command` and `protected` in `config.json`. Many test runners,
   `node --test` among them, succeed when they find no tests. `mustPrint` is a pattern that the output must contain, so that
   a run that ran nothing fails. Adjust it if you change the command.
4. Merge all this yourself, before the agent starts.
5. Add a `CODEOWNERS` file that names you for `/.github/`. In the branch rules, require the checks `agent-gate-protected-files` and `agent-gate-acceptance-tests`, and require a
   review by a code owner for `.github/`.

The protected-files check uses `pull_request_target`, so that a pull request cannot edit its own judge. GitHub
[blocks that event by default in public repositories](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target);
you have to allow it in an Actions policy. It only compares commits. Keep it that way: GitHub warns against running a
pull request's code under this event.

The acceptance folder, `.agent-gate/` and `.github/` are always protected. When you want to change a test yourself, do it
in a separate pull request. The protected-files check fails that one too, as intended, so you need the right to bypass
the required checks, and must review such a change yourself.

## With `/goal` and `/code-review`

The gate compares commits. Start the agent on a new branch (`git switch -c work`) and have it commit there. If it commits
on `main`, the local check would compare `main` with itself, and the gate fails with "nothing to compare". In Claude Code:

```text
/goal Commit your work, then run `node .agent-gate/gate.mjs --repo . --base main` and show its output. It must end with "agent-gate: passed". Never change files under acceptance/ or .agent-gate/.
```

The [goal checker](https://code.claude.com/docs/en/goal) reads only the conversation and runs nothing, so the output has
to be shown. Then run [`/code-review`](https://code.claude.com/docs/en/code-review-local) for what tests do not cover.
The local run is a convenience for the agent. **The check in CI is the one that counts**, because the agent can change or
skip anything on its own machine.

Running it locally replaces the acceptance folder with the base version; it refuses if that folder has uncommitted
changes.

## What it cannot protect against

- **Code that cheats the test.** The change and the tests run in one process. Code can detect the test, hard-code the
  expected answers or patch the test runner.
- **Weak or missing tests.** It only checks what your tests check.
- **Files you did not protect.** Dependencies, build scripts and configuration can change what a test means.
- **Weak repository settings.** If the checks are not required, or the agent has owner or administrator rights or can
  push to the base branch, the gate does not stop it.
- **A look-alike check.** A change can add a workflow with a job of the same name. The protected-files check fails such a
  change; still review every change under `.github/`.
- **Harm while it runs.** It is not a sandbox.

Similar, more complete tools: [coding-agent-test-gate](https://github.com/phanes-ads/coding-agent-test-gate),
[no_human](https://github.com/no-human-ai/no_human), [Software Factory](https://github.com/agentrail-co/software-factory).
