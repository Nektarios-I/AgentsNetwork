# Reviewer Output Schema

Return a structured response with these fields:

- `verdict`
- `severity`
- `confidence`
- `summary`
- `reasons`
- `blockingIssues`
- `nonBlockingIssues`
- `recommendedActions`
- `needsRemediation`
- `shouldEscalate`

Allowed verdicts:

- `approve`
- `approve_with_notes`
- `request_changes`
- `insufficient_evidence`
- `reject`
- `escalate`
