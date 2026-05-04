# Evidence Model

## Purpose

This document defines what evidence is required for review and how evidence should be represented.

Evidence is the bridge between worker execution and reviewer judgment.
Without a stable evidence model, reviews become inconsistent and hard to trust.

## Goals

- Make review inputs explicit
- Keep evidence collection adapter-aware but format-normalized
- Support different worker styles without changing reviewer semantics
- Distinguish evidence references from stored artifacts
- Keep evidence package-owned and reproducible where possible

## Evidence bundle

A reviewable run should produce an evidence bundle.

An evidence bundle contains:

- metadata
- execution summary
- code-change evidence
- validation evidence
- external references
- artifact references
- completeness assessment

## Core evidence sections

### 1. Metadata

Required:

- task id
- run id
- adapter id
- repository identifier
- branch reference if applicable
- PR reference if applicable
- timestamps
- policy profile
- reviewer profile

### 2. Execution summary

Required:

- worker objective summary
- execution mode
- current status summary
- worker-generated summary if available
- run duration if known
- remediation iteration count

### 3. Code-change evidence

Examples:

- changed files list
- diff summary
- commit references
- patch artifact paths
- PR file summaries

At least one code-change representation should exist for any change-producing run.

### 4. Validation evidence

Examples:

- check run summaries
- test suite summaries
- lint summaries
- build summaries
- command exit statuses
- structured validation logs

Validation evidence is critical for auto-approval decisions.

### 5. External references

Examples:

- issue URL
- PR URL
- workflow run URL
- session id
- CLI transcript path
- command log path

These references help reconstruct the run without embedding every raw artifact into the normalized payload.

### 6. Artifact references

Examples:

- saved diff file
- normalized transcript
- captured logs
- screenshots
- generated reports
- test result files

Artifacts should be stored in package-owned paths or referenced by stable external ids.

### 7. Completeness assessment

The bundle must explicitly state:

- required evidence categories
- present categories
- missing categories
- completeness score or level
- collection warnings

## Evidence levels

Use qualitative completeness levels:

- `minimal`
- `partial`
- `sufficient`
- `strong`

Meaning:

- `minimal` — too little evidence for safe review
- `partial` — review may proceed only under permissive policy
- `sufficient` — review may proceed normally
- `strong` — evidence is rich enough for confident review and auditing

## Minimum evidence for phase 1 Copilot PR flow

The baseline minimum is:

- repository reference
- task id and run id
- adapter id
- PR reference
- changed file summary or diff summary
- test/check result summary
- worker summary if available
- policy profile
- timestamps

Without these, approval must be blocked.

## Evidence sources by worker type

### PR-based worker

Examples:

- PR files changed
- PR timeline
- check statuses
- linked issue
- session summaries
- commands run
- tests run

### Local CLI worker

Examples:

- local git diff
- stdout/stderr transcript
- exit code
- generated file list
- local test results
- command invocation metadata

### Interactive/IDE worker

Examples:

- session transcript references
- change set
- exported chat/session metadata
- explicit command history if available

## Normalization rules

Evidence normalization should:

- preserve meaning
- avoid tool-specific noise in the shared schema
- keep large raw artifacts outside the core payload
- make absence of evidence explicit
- keep field names stable across worker types

## Missing evidence behavior

Missing evidence must never be silently ignored.

The evidence bundle must explicitly track:

- which evidence was expected
- which evidence could not be collected
- why it could not be collected
- whether recovery is possible

## Evidence storage rules

- Store artifacts in package-owned directories
- Use stable file names when possible
- Do not write artifacts into arbitrary host-project paths
- Keep references separate from payload bodies when artifacts are large
- Tag artifacts with run id and category

## Reviewer interaction

The reviewer should receive:

- normalized evidence summary
- important artifact excerpts
- references to full artifacts where needed
- explicit completeness status

The reviewer should not need to interpret raw external payload formats directly.

## Future extensions

Later versions may add:

- screenshots
- benchmark reports
- semantic diff summaries
- reviewer-generated annotations
- cross-run evidence comparisons
