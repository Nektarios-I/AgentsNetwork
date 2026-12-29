# The ten-task comparison

The material of the comparison in the [case study](../docs/CASE_STUDY.md): an agent alone against the same agent inside
ACP, December 2026. You can re-score the published changes, or repeat the comparison with your own agent or tool.

| File | What it holds |
|---|---|
| [tasks.json](tasks.json) | Start commit, the ten exact task texts, the four commands both sides got, protected paths |
| [hidden/](hidden/) | The hidden tests |
| [run-hidden.mjs](run-hidden.mjs) | Copies the hidden tests into a checkout, runs them and removes them |
| [changes/](changes/) | The 20 changes, as patches against the start commit (`NN-alone`, `NN-acp`) |
| [results.md](results.md) | Results by task, and the scoring rules |

## Re-score a published change

Needs Node.js 25, Git and Redis (WSL or Docker on Windows). Tasks 6 and 7 also need Microsoft Edge or Chrome.

```bash
git clone https://github.com/Nektarios-I/AgentsNetwork.git score
cd score
git checkout 0947c6f111f79237d9747ae2ec57da840b396b17
node scripts/resolve-pnpm.mjs install --frozen-lockfile
git apply ../AgentsNetwork/evaluation/changes/01-alone.patch
node ../AgentsNetwork/evaluation/run-hidden.mjs . 01
```

This assumes a second clone of the current repository in `../AgentsNetwork`. Use a fresh checkout for every patch, and
score one at a time: several tasks use fixed network ports.

The start commit must be reachable in your clone. It is, as long as the project's branches were merged with merge
commits and not squashed.

## Repeat the comparison

1. Give every run its own clone, at the start commit, **without this folder** and without a remote. An agent that can
   read the hidden tests makes the result worthless.
2. Give both sides the same task text, followed by `added_to_every_task`, and the same commands.

In the published run the two sides did not get identical prompts. ACP sent its own. The agent alone also got: the four
commands, "Run each one separately and exactly as written; other shell commands may be refused", the protected paths,
"Complete the task without asking questions, because nobody can answer now" and a request for a short summary. It ran as
`claude --print` with `--permission-mode dontAsk`, no slash commands, model `sonnet`, the tools
`Read,Glob,Grep,Edit,Write,Bash`, and shell access only to the four commands and the unit and integration test runners.
3. Start odd tasks with the agent alone and even tasks with the other side.
4. Score work when the agent or the tool says it is finished.

## What is not here

The session logs, the run scripts (they depend on one machine) and the reference solution. The logs are therefore not
checkable by others; the patches and tests are.

The hidden tests are public now. A model trained or searching after December 2026 may have seen them.
