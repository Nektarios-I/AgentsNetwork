# Deployment

## Purpose

This document explains how the package is expected to run in local, CI, and future production-style environments.

The deployment model must preserve self-containment and avoid host-project collisions.

## Deployment goals

- make local development reproducible,
- keep CI deterministic,
- allow optional production-style execution later,
- avoid hard dependencies on a specific host repository shape,
- keep runtime services namespaced and easy to start/stop.

## Local deployment

Local usage should rely on:

- pnpm workspace scripts,
- Docker Compose profiles,
- repository-local config files,
- package-owned runtime paths,
- and explicit environment variables.

Local services should be started only when needed.

## CI deployment

CI should:

- run lint, typecheck, tests, and smoke checks,
- use the same repository-local config model as local development,
- avoid depending on manual machine setup,
- and keep secrets isolated to the CI secret store.

## Runtime topology

The initial topology should be:

- control-plane API process,
- worker process,
- optional Redis service,
- optional observability collector.

The package should not require all optional services for every command.

## Docker Compose profiles

Use Compose profiles to keep infrastructure optional.

Recommended profiles:

- `core` for required local dependencies,
- `observability` for tracing and log collection,
- `dev` for a full local experience,
- `ci` only if a CI-specific service set becomes necessary.

## Configuration boundaries

Deployment-specific settings belong in:

- `.env.example`
- `config/app.config.yaml`
- `docker-compose.yml`
- package-local runtime env files

Deployment-specific secrets do not belong in committed config.

## Future production path

If the project later grows into a production-style deployment, the preferred direction is:

- immutable package builds,
- containerized services,
- externalized secrets,
- explicit observability endpoints,
- and strict versioned config.

## Non-goals

This document does not define cloud vendor-specific deployment or repository-hosted production infrastructure.
