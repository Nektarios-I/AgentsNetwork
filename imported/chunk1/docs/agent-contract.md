# Agent Contract

## Purpose

This document defines the required behavior and interfaces for all worker-agent adapters.

Every current and future worker integration must conform to this contract.

Examples:

- Copilot PR adapter
- Aider adapter
- Claude Code adapter
- Gemini CLI adapter
- Continue adapter

The purpose of the contract is to keep the core orchestration logic stable even when worker tools differ radically in:

- execution location,
- interactivity,
- output format,
- session model,
- and evidence availability.

## Design goals

The agent contract must:

- isolate tool-specific behavior inside adapters,
- expose a small stable surface to the orchestrator,
- support both synchronous and asynchronous execution models,
- support CLI tools and PR-based remote tools,
- support future tools that do not exist yet.

## Contract model

Every adapter must implement the following logical responsibilities:

1. Identity
2. Capability declaration
3. Input validation
4. Task submission
5. Status polling or event mapping
6. Result normalization
7. Evidence reference reporting
8. Error classification
9. Cancellation support
10. Health reporting

## Required concepts

### Adapter identity

Each adapter must expose:

- unique adapter id
- human-readable name
- version
- supported worker family
- supported execution mode

Example execution modes:

- `remote_pr`
- `local_cli`
- `local_repo_edit`
- `interactive_session`
- `ci_job`

### Capability declaration

Each adapter must declare capabilities in machine-readable form.

Examples:

- can_create_pr
- can_edit_local_files
- can_run_tests
- can_stream_logs
- can_accept_followup_instructions
- can_cancel_run
- can_resume_run
- can_collect_artifacts
- can_operate_without_git
- requires_network
- requires_github

Capabilities must be declarative.
The orchestrator must not infer capabilities from adapter names.

### Task intake

Every adapter must accept a normalized task input containing at least:

- task id
- run id
- target repository descriptor
- worker instructions
- relevant config references
- execution policy
- evidence requirements
- environment constraints

Adapters may transform this input into tool-specific forms, but they must not mutate the canonical task definition.

### Task submission

Each adapter must expose a submission operation that:

- accepts a normalized execution context,
- validates required preconditions,
- starts the task,
- and returns a normalized submission result.

A submission result must include:

- adapter run reference
- initial lifecycle state
- any external identifiers created
- initial metadata
- whether the execution is synchronous or asynchronous
