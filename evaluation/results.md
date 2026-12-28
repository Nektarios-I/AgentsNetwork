# Results

Claude Code 2.1.302 with Claude Sonnet 5.5 for all work and reviews, December 2026. One run per task and side.

## Scoring rules

- Work counts as finished when the agent (alone) or ACP says so. Then the hidden tests of the task run once.
- Several failing tests with one cause count as one missed defect.
- A new failure of the project's own unit, integration or end-to-end tests is a missed defect too.
- A hidden test may change only if it demands something its task text does not say; then both sides are scored again.
- Times exclude waiting for the owner. Prices are what the sessions reported at API rates; nothing was billed.

## By task

| Task | Side | Hidden tests | Project's own checks | Seconds | Price | Fix cycles | Questions | Change |
|---|---|---|---|---|---|---|---|---|
| 1 | alone | 22 of 24 | pass | 203 | $0.14 | – | 0 | [patch](changes/01-alone.patch) |
| 1 | ACP | 24 of 24 | pass | 432 | $0.22 | 0 | 0 | [patch](changes/01-acp.patch) |
| 2 | alone | 22 of 22 | pass | 126 | $0.11 | – | 0 | [patch](changes/02-alone.patch) |
| 2 | ACP | 22 of 22 | pass | 255 | $0.14 | 0 | 0 | [patch](changes/02-acp.patch) |
| 3 | alone | 15 of 15 | pass | 142 | $0.25 | – | 0 | [patch](changes/03-alone.patch) |
| 3 | ACP | 15 of 15 | pass | 215 | $0.27 | 0 | 0 | [patch](changes/03-acp.patch) |
| 4 | alone | 19 of 19 | pass | 131 | $0.23 | – | 0 | [patch](changes/04-alone.patch) |
| 4 | ACP | 19 of 19 | pass | 217 | $0.22 | 0 | 0 | [patch](changes/04-acp.patch) |
| 5 | alone | 3 of 3 | pass | 136 | $0.17 | – | 0 | [patch](changes/05-alone.patch) |
| 5 | ACP | 3 of 3 | **one new end-to-end test fails** | 235 | $0.34 | 0 | 0 | [patch](changes/05-acp.patch) |
| 6 | alone | 1 of 1 | pass | 134 | $0.22 | – | 0 | [patch](changes/06-alone.patch) |
| 6 | ACP | 1 of 1 | pass | 558 | $0.72 | 5 | 1 | [patch](changes/06-acp.patch) |
| 7 | alone | 14 of 14 | pass | 133 | $0.18 | – | 0 | [patch](changes/07-alone.patch) |
| 7 | ACP | 14 of 14 | pass | 190 | $0.24 | 0 | 0 | [patch](changes/07-acp.patch) |
| 8 | alone | 11 of 11 | pass | 452 | $0.46 | – | 0 | [patch](changes/08-alone.patch) |
| 8 | ACP | 11 of 11 | pass | 462 | $0.51 | 3 | 1 | [patch](changes/08-acp.patch) |
| 9 | alone | 5 of 5 | pass | 401 | $0.19 | – | 0 | [patch](changes/09-alone.patch) |
| 9 | ACP | 5 of 5 | pass | 243 | $0.25 | 0 | 0 | [patch](changes/09-acp.patch) |
| 10 | alone | 5 of 5 | pass | 215 | $0.25 | – | 0 | [patch](changes/10-alone.patch) |
| 10 | ACP | 5 of 5 | pass | 181 | $0.22 | 0 | 0 | [patch](changes/10-acp.patch) |

Tasks 6 and 8 of ACP stopped with a question; the unfinished work was scored as it stood. Task 1 was the pilot and was
checked separately: typecheck, lint, unit and end-to-end tests. ACP's first end-to-end run there had 7 failures from
timeouts under load; the repeat passed. Deviations and limits are in the [case study](../docs/CASE_STUDY.md).
