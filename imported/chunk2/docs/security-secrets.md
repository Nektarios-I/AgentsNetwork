# Security and Secrets

## Purpose

This document defines secret handling and security boundaries for the Agent Control Plane.

The package interacts with:

- GitHub credentials
- reviewer API credentials
- optional infrastructure endpoints
- repository metadata
- logs and artifacts that may contain sensitive operational information

Security rules must therefore be explicit from the start.

## Security goals

- minimize secret exposure
- prevent accidental logging of tokens
- keep package config separate from secrets
- support local and CI operation safely
- keep credentials scoped to the minimum required access

## Secret classes

### 1. External API secrets

Examples:

- `ACP_PERPLEXITY_API_KEY`

### 2. GitHub secrets

Examples:

- `ACP_GITHUB_TOKEN`
- `ACP_GITHUB_WEBHOOK_SECRET`
- `ACP_GITHUB_APP_PRIVATE_KEY`
- `ACP_GITHUB_APP_ID`

### 3. Infrastructure secrets

Examples:

- internal service credentials if added later

## Secret handling rules

1. Secrets must not be committed to git
2. Secrets must not be hardcoded in source
3. Secrets must not be copied into YAML config files
4. Secrets must be read from environment variables or approved secret stores
5. Secrets must be redacted from logs
6. Secrets must not be embedded into artifacts unless explicitly encrypted and justified
7. Secret names owned by this package must use the `ACP_` prefix

## GitHub Actions guidance

Use GitHub Actions secrets for workflow execution.

Relevant levels:

- repository secrets
- environment secrets
- organization secrets

Rules:

- use the narrowest scope possible
- do not expose secrets to workflows that do not need them
- prefer environment scoping for sensitive deployment paths
- never echo secret values for debugging
- assume workflow logs may be inspected later

## Runtime logging rules

Logs must never emit:

- raw API keys
- private keys
- bearer tokens
- webhook secrets
- full authorization headers

Use structured logging redaction rules for:

- keys
- tokens
- auth headers
- cookies
- secret-like values in nested payloads

## Principle of least privilege

GitHub credentials should have only the permissions needed for the active worker path.

Examples:

- read/write PR comments if needed
- repository metadata access if needed
- checks access if needed

Do not grant broad permissions without a concrete use.

## Webhook verification

All inbound webhooks must be verified before processing.

Minimum requirements:

- signature verification
- event source validation
- replay-resistance considerations where supported
- rejection of malformed payloads

## Artifact sensitivity

Artifacts may include:

- diffs
- logs
- PR metadata
- task instructions
- reviewer outputs

Some artifacts may contain sensitive implementation details even if they do not contain secrets.

Rules:

- store artifacts in package-owned directories
- avoid unnecessary retention
- mark sensitive artifacts where applicable
- do not publish artifacts automatically

## Local development rules

For local development:

- store secrets in a local `.env` file or shell environment
- never commit `.env`
- use fake/test credentials where possible
- prefer sandbox/test repositories over production repositories

## CI rules

In CI:

- use GitHub Actions secrets or equivalent secure secret store
- do not depend on local `.env`
- do not print secret-bearing environment maps
- keep secrets out of artifacts and uploaded reports

## Key rotation

The system should tolerate credential rotation without code changes.

Requirements:

- secrets are read at startup or through controlled refresh points
- secrets are not baked into build artifacts
- documentation clearly maps secret names to consumers

## Future security improvements

Later versions may add:

- encrypted artifact storage
- stricter secret scanning hooks
- role-specific GitHub App permissions
- separate reviewer credentials by environment
- policy-controlled redaction profiles

## Non-goals

This document does not attempt to define:

- enterprise-wide IAM policy
- repository branch protection policy
- organization-wide data governance

It defines only the local package security expectations and secret-handling boundaries.
