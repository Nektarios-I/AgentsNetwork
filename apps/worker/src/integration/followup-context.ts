import type { AdapterFollowupContext } from "@acp/adapter-sdk";
import type { RunProjection } from "@acp/persistence";
import type { Task } from "@acp/contracts";

export function buildFollowupContextFromProjection(
  projection: RunProjection | undefined,
  task?: Task
): AdapterFollowupContext | undefined {
  const metadata = projection?.run.metadata ?? {};
  const submission = metadata.adapterSubmissionResult as
    | { externalIds?: Record<string, string> }
    | undefined;
  const githubPullRequest = metadata.githubPullRequest as { number?: number } | undefined;
  const issueNumberRaw = submission?.externalIds?.github_issue;
  const parsedIssueNumber = issueNumberRaw ? Number.parseInt(issueNumberRaw, 10) : undefined;

  const owner = task?.targetRepository.owner;
  const repo = task?.targetRepository.name;

  if (!projection && !owner && !repo && !parsedIssueNumber && !githubPullRequest?.number) {
    return undefined;
  }

  return {
    runId: projection?.run.id,
    github: {
      owner,
      repo,
      issueNumber: Number.isFinite(parsedIssueNumber) ? parsedIssueNumber : undefined,
      prNumber: githubPullRequest?.number
    }
  };
}
