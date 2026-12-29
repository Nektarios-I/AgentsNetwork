# Onboarding Copilot

> **Historical document.** ACP is a completed experiment. This text is not current; see the [case study](CASE_STUDY.md).

## Purpose

This document is written for GitHub Copilot and for humans supervising Copilot.

Its goal is to make the repository intent explicit before implementation begins.

Read this document together with:

- `docs/architecture.md`
- `docs/folder-structure.md`
- `docs/agent-contract.md`
- `docs/orchestration-lifecycle.md`
- `docs/self-containment.md`

## Project mission

Build a self-contained, plug-and-play orchestration package that can supervise AI coding agents across repositories.

The package must:

- remain independent from the host project,
- support multiple worker adapters over time,
- start with a strong Copilot PR + Perplexity reviewer path,
- keep logs, tests, config, and runtime state inside package-owned boundaries,
- and avoid assumptions that would cause environment collisions.

## Phase-1 implementation target

Implement the minimum reliable vertical slice for:

- task intake
- run creation
- orchestration lifecycle
- Copilot PR adapter
- evidence collection
- Perplexity review
- remediation decision
- GitHub PR comment feedback loop

Do not try to build all adapters at once.
