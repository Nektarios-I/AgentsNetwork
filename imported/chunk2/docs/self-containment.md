# Self-Containment

## Purpose

This document defines how the Agent Control Plane remains plug-and-play and isolated from the host repository.

Self-containment is a hard requirement, not a convenience feature.

## Goals

- avoid collisions with host-project tooling,
- avoid leaking package state into the host repository,
- minimize manual reconfiguration across projects,
- keep local development reproducible,
- keep runtime artifacts namespaced and discoverable.

## Isolation rules

### 1. Namespaced environment variables

All environment variables owned by this package must use the `ACP_` prefix.

Examples:

- `ACP_HTTP_PORT`
- `ACP_REDIS_URL`
- `ACP_PERPLEXITY_API_KEY`

This prevents collision with host-project variables.

### 2. Package-owned local state

All package runtime state must stay inside package-owned folders.

Allowed examples:

- `.acp/data`
- `.acp/artifacts`
- `logging/runs`
- `testing/output`

Forbidden examples:

- arbitrary temp files in the repository root
- writing cache state into unrelated host folders
- reusing host-project log directories

### 3. Package-owned infrastructure

The package must be able to run its optional local infrastructure through its own Docker Compose configuration.

Services should use package-selected ports and profiles.
Profiles allow services to be started only when needed.

### 4. No host-toolchain assumptions

The package must not assume:

- a host Redis instance,
- a host tracing collector,
- a host Node configuration,
- a host package-manager policy,
- or host repo scripts matching its needs.

### 5. Controlled host interaction only

The package may interact with the host repository only through:

- explicit repository reads,
- worker-agent actions,
- GitHub APIs,
- explicit task and config input,
- and configured output/artifact paths.

### 6. No silent global install dependencies

Any required tool must either:

- be provided through package dependencies,
- be documented as an explicit prerequisite,
- or be isolated through containerized/dev-owned execution.

### 7. Predictable ports and paths

Default ports, data folders, artifact folders, and log folders must be declared centrally and be overridable through namespaced config.

## Allowed coupling

The package may depend on:

- the existence of a target repository,
- repository read access,
- worker-specific credentials when using that worker,
- GitHub repository access for GitHub-based flows.

The package may not depend on:

- the host repository’s app architecture,
- the host repository’s infra stack,
- the host repository’s logger,
- the host repository’s tests,
- or the host repository’s internal config conventions.

## Testing implications

Self-containment must be tested.

At minimum, tests should verify:

- paths resolve into package-owned folders,
- env parsing rejects unprefixed package env names,
- local infra can start independently,
- logs and test artifacts stay inside package-owned directories.

## Operational implications

When something fails, the first place to inspect should be package-owned:

- package logs
- package artifacts
- package test reports
- package runtime data

Debugging must not require guessing where host-repo side effects were written.

## Practical rule

If a design choice makes the package easier to start in one repository but harder to move safely to another, reject it.
