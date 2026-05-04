---
applyTo: "packages/github-*/**,**/*github*.ts,**/*webhook*.ts,**/*pull-request*.ts,**/*issue*.ts,**/*comment*.ts"
---

# GitHub Integration Instructions

## Goal

These instructions apply to GitHub-facing code:

- webhook handlers
- GitHub API clients/adapters
- issue and pull request readers/writers
- comment and review services
- workflow-triggering integrations
- GitHub event normalization

This layer must be precise about GitHub object types and event semantics.

## Object distinctions are mandatory

Always distinguish clearly between:

- issue
- pull request
- issue comment
- pull request timeline comment
- pull request review
- pull request review comment
- webhook event
- check run / check status / result
- review request / reviewer / approval state

Do not use these terms interchangeably in code, comments, or explanations.

## Integration design rules

- Keep GitHub API concerns in integration/adaptor files.
- Normalize GitHub payloads before they influence orchestration logic.
- Prefer explicit mapping from GitHub object shape to internal types.
- Keep request construction, response parsing, and higher-level service logic separated where the package already follows that pattern.
- Preserve enough raw metadata for debugging and traceability, but do not let raw webhook/API shapes spread through the codebase without control.

## Webhook behavior

For webhook-related code:

- treat incoming payloads as untrusted input,
- validate signature/authenticity where applicable,
- parse event type explicitly,
- branch on event semantics deliberately,
- and reject unsupported or ambiguous events cleanly.

Do not write webhook handlers that make broad assumptions from partial payload context.

## Comment and review behavior

When dealing with comments and reviews:

- be explicit about whether the code is reading or writing issue comments, PR timeline comments, PR reviews, or line-level review comments,
- name functions and files accordingly,
- and ensure orchestration logic uses the correct concept for the intended workflow step.

If the system posts instructions back to a worker through GitHub, make that channel explicit and do not blur it with human review comments unless the design intentionally does so.

## Pull request workflow behavior

For pull-request-related code:

- model the PR as a workflow surface, not just a text thread,
- keep explicit track of identifiers, states, and relevant URLs/metadata,
- distinguish repository state from review state,
- and avoid hiding workflow assumptions in string matching or incidental conventions.

## Error and retry behavior

- Keep GitHub API failures distinguishable from internal domain failures.
- Include status codes and relevant identifiers where useful.
- Make retry assumptions explicit if retry logic exists.
- Avoid swallowing non-OK responses.

## Security and correctness

- Treat webhook verification and authentication as boundary concerns.
- Do not assume event payload completeness beyond documented fields you actually validate.
- Be careful with idempotency if the same webhook/event could be delivered more than once.
- Prefer explicit handling of unsupported cases over accidental fallthrough.

## Testing expectations

When GitHub integration code changes, test as applicable:

- supported event parsing
- unsupported event rejection
- issue vs PR distinction behavior
- timeline comment vs review comment handling
- malformed payload handling
- non-OK API response mapping
- webhook verification logic
- idempotent behavior if relevant

## Required consistency checks

Before finalizing GitHub-related changes, compare against:

- internal contracts for GitHub-derived objects
- neighboring reader/service/client files
- workflow assumptions in orchestrator code
- reviewer loop expectations for posting or reading feedback
- naming consistency across issue/pr/comment/review files

If the terminology or semantics drift, fix the naming before adding more code.

## Avoid these mistakes

- treating pull requests and issues as fully identical in all contexts
- confusing review comments with timeline comments
- parsing webhook payloads loosely and relying on luck
- using generic names like `commentService` when multiple comment types exist
- spreading raw GitHub payload shapes into unrelated packages
- claiming support for a GitHub flow that has not been mapped precisely

## Preferred response behavior

For GitHub-integration tasks, structure responses as:

1. GitHub object(s) involved
2. Exact semantics that matter
3. Files and ownership
4. Plan
5. Proposed changes
6. Consistency check
7. Validation and edge cases
