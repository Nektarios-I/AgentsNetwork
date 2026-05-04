# ADR 0003: Adapter Interface

## Status

Accepted

## Context

The project must support multiple worker tools with different execution styles:

- PR-based remote workers
- local CLI agents
- interactive sessions
- future unknown tools

## Decision

Use a capability-based adapter interface behind a shared SDK.

## Consequences

- The orchestrator can treat every worker through the same contract.
- Adapter-specific details stay isolated.
- New tools can be added without rewriting orchestration logic.
- Contract tests can validate behavior consistently.

## Alternatives considered

- hardcoding special cases per agent in the orchestrator
- defining separate orchestration flows for each tool
- letting each agent shape the core data model

## Why rejected

Those approaches create branching complexity and make future adapters expensive to add.
