# Orchestration Lifecycle

## Purpose

This document defines the lifecycle of a task run from intake to termination.

The lifecycle must be stable across worker types.
Different adapters may implement execution differently, but the orchestration semantics must stay consistent.

## Core lifecycle idea

A task run moves through a small number of controlled states.

The orchestrator is the only component that may authorize state transitions.

Adapters report events and results.
They do not control orchestration policy.

## Lifecycle entities

### Task

The desired unit of work.

A task describes:

- the objective,
- constraints,
- target repository,
- selected worker class,
- evidence requirements,
- policy profile,
- and reviewer settings.

### Run

A concrete execution instance of a task.

A task may eventually have multiple runs over time, but each run has one lifecycle timeline.

### Event

A recorded fact that may influence run state.

Examples:

- task submitted
- PR created
- status updated
- test suite failed
- evidence bundle built
- review completed
- remediation requested

### Review decision

A structured reviewer output normalized into:

- verdict
- severity
- reasons
- remediation suggestions
- confidence
- evidence references

## State model

The normalized run states are:

1. `created`
2. `validated`
3. `queued`
4. `submitted`
5. `running`
6. `waiting_for_external_event`
7. `collecting_evidence`
8. `review_pending`
9. `review_in_progress`
10. `review_completed`
11. `remediation_requested`
12. `approved`
13. `completed`
14. `failed`
15. `cancelled`
16. `escalated`

Not every worker uses every state directly, but all runs must map into this model.

## State definitions

### `created`

The run exists but has not yet been validated.

### `validated`

The task input, config, adapter availability, and policy requirements have been validated.

### `queued`

The run is waiting for a worker process or queue consumer.

### `submitted`

The worker adapter has accepted the task and returned an external handle.

### `running`

The worker is actively executing.

### `waiting_for_external_event`

The run is blocked on an external state change such as:

- PR update
- webhook
- workflow completion
- user comment processing
- remote worker progress

### `collecting_evidence`

The execution phase is sufficiently complete that evidence collection can begin.

### `review_pending`

Evidence exists and a review job has been queued.

### `review_in_progress`

The reviewer is actively evaluating the evidence bundle.

### `review_completed`

The reviewer has returned a structured decision.

### `remediation_requested`

The review outcome requires additional worker changes.

### `approved`

The result satisfies review and policy requirements.

### `completed`

The run has reached a terminal successful state.

### `failed`

The run has reached a terminal unsuccessful state.

### `cancelled`

The run was intentionally stopped.

### `escalated`

The run requires human attention and is intentionally paused or terminated from automation.

## Canonical transitions

Allowed transitions are:

- `created -> validated`
- `validated -> queued`
- `queued -> submitted`
- `submitted -> running`
- `running -> waiting_for_external_event`
- `running -> collecting_evidence`
- `waiting_for_external_event -> running`
- `waiting_for_external_event -> collecting_evidence`
- `collecting_evidence -> review_pending`
- `review_pending -> review_in_progress`
- `review_in_progress -> review_completed`
- `review_completed -> remediation_requested`
- `review_completed -> approved`
- `approved -> completed`
- `review_completed -> escalated`
- `submitted -> failed`
- `running -> failed`
- `collecting_evidence -> failed`
- `review_in_progress -> failed`
- `created -> cancelled`
- `validated -> cancelled`
- `queued -> cancelled`
- `submitted -> cancelled`
- `running -> cancelled`
- `waiting_for_external_event -> cancelled`
- `remediation_requested -> running`
- `remediation_requested -> waiting_for_external_event`
- `remediation_requested -> failed`
- `remediation_requested -> escalated`

Any transition not listed above is invalid unless the lifecycle document and state machine are updated together.

## Decision points

### Validation gate

Before a run is queued, verify:

- adapter is registered
- adapter health check passes
- required config exists
- required policy exists
- required reviewer exists
- host repository target is valid

### Submission gate

Before a run is submitted, verify:

- selected adapter supports required capabilities
- execution mode is allowed by policy
- required external credentials are available

### Evidence gate

A run may not enter review until the minimum evidence bundle is present.

Minimum evidence for phase 1 Copilot PR flow should usually include:

- PR reference
- changed files or diff summary
- checks/test result summary
- worker summary
- run metadata

### Review gate

A run may not be approved unless:

- a structured review decision exists
- policy evaluation allows approval
- no blocking severity remains unresolved

### Escalation gate

A run must escalate when:

- retry budget is exhausted
- malformed outputs prevent safe normalization
- evidence is incomplete and cannot be recovered
- policy requires human intervention
- external systems remain unavailable beyond allowed thresholds

## Phase-1 reference flow: Copilot PR path

1. Task is created.
2. Task is validated.
3. Copilot PR adapter submits the task by creating or associating the external work context.
4. The run enters `submitted`.
5. Copilot creates its initial PR and empty commit anchor.
6. The run enters `running` or `waiting_for_external_event` depending on timing.
7. Additional commits, checks, and PR updates occur.
8. Evidence collection begins once the work is reviewable.
9. The run enters review.
10. Perplexity reviewer returns a structured verdict.
11. If remediation is needed, the system posts a structured `@copilot` PR comment.
12. The run returns to execution states.
13. If approved, the run enters `approved` then `completed`.

## Retry and remediation

Retries and remediation are not the same thing.

### Retry

A retry repeats or re-attempts an operation due to execution failure.

Examples:

- temporary GitHub API outage
- transient network failure
- queue consumer crash

### Remediation

Remediation asks the worker to improve its implementation after review.

Examples:

- fix missing validation
- add tests
- correct logic
- reduce scope
- address policy violations

The lifecycle must distinguish these clearly.

## Terminal states

The terminal states are:

- `completed`
- `failed`
- `cancelled`
- `escalated`

After entering a terminal state, no automatic transition may occur without creating a new run or explicit administrative recovery logic.

## Event recording

Every meaningful transition must emit an internal event.

At minimum, record:

- timestamp
- run id
- task id
- previous state
- new state
- event type
- cause
- actor
- adapter id if relevant
- correlation id

This event history is required for:

- debugging
- observability
- auditing
- replay reasoning
- test verification

## Lifecycle invariants

1. Only the orchestrator authorizes state transitions.
2. Adapters may suggest state changes through normalized events, but not enforce them.
3. Review must occur only after evidence collection.
4. Approval must occur only after review and policy evaluation.
5. Terminal states must be final unless explicit recovery rules exist.
6. Invalid transitions must fail loudly.

## Future evolution

The lifecycle may later support:

- multiple reviewers
- multi-stage evidence collection
- human approval checkpoints
- branch-specific policy paths
- chained worker runs
- scheduled re-review

These should extend the model without breaking the phase-1 semantics.
