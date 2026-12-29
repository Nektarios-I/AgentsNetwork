import type { Redis as RedisClient } from "ioredis";
import { resolveIntegrationConfiguration, type ResolvedIntegrationConfiguration } from "@acp/config-loader";
import type { RunDelivery } from "@acp/contracts";
import { hasRemote, pushRunBranch, redactSecrets, UnpublishedBaseError, type RunWorktree } from "@acp/evidence";
import { PullsClient, RepositoryClient, resolveGitHubAccess } from "@acp/github-integration";
import { build_pull_request_text } from "@acp/orchestrator";
import { EvidenceStore, UsageStore, type RunProjection, type RunProjectionStore } from "@acp/persistence";

const MAX_ATTEMPTS = 8;

/** Trying again would not help; the user has to do something first. */
class DeliveryRefusedError extends Error {}

/** There is no pull request to open, and that is not a problem to solve. */
class NothingToDeliverError extends DeliveryRefusedError {}

type ClosedWorkspace = RunWorktree & { head_commit?: string; withheld_files?: string[]; removed_at?: string };

function is_due({ run, task, delivery }: RunProjection): boolean {
  return (
    run.state === "completed" &&
    task?.deliver_as === "pull_request" &&
    delivery?.status !== "delivered" &&
    delivery?.status !== "failed" &&
    delivery?.status !== "skipped" &&
    (delivery?.next_try_at === undefined || Date.parse(delivery.next_try_at) <= Date.now())
  );
}

/** Opens a pull request for a completed run. Nothing in ACP merges it. */
export async function deliver_if_due(
  store: RunProjectionStore,
  redis: RedisClient,
  projection: RunProjection
): Promise<RunDelivery | undefined> {
  if (!is_due(projection)) {
    return undefined;
  }

  const attempts = (projection.delivery?.attempts ?? 0) + 1;
  let delivery: RunDelivery;
  try {
    delivery = { status: "delivered", attempts, url: await open_pull_request(redis, projection, resolveIntegrationConfiguration()) };
  } catch (error) {
    const final = error instanceof DeliveryRefusedError || error instanceof UnpublishedBaseError || attempts >= MAX_ATTEMPTS;
    delivery = {
      status: error instanceof NothingToDeliverError ? "skipped" : final ? "failed" : "retrying",
      attempts,
      error: error instanceof Error ? error.message : String(error),
      next_try_at: final ? undefined : new Date(Date.now() + 60_000 * 2 ** (attempts - 1)).toISOString()
    };
  }
  await store.update(projection.run.id, (current) => ({ ...current, delivery }));
  return delivery;
}

async function open_pull_request(
  redis: RedisClient,
  { run, task, evidenceBundleId, last_review }: RunProjection,
  { github }: ResolvedIntegrationConfiguration
): Promise<string> {
  const workspace = run.metadata.workspace as ClosedWorkspace | undefined;
  if (!task || !workspace?.head_commit) {
    throw new NothingToDeliverError("The run has no branch, because its worker did not change a local repository.");
  }
  if (workspace.head_commit === workspace.base_commit) {
    throw new NothingToDeliverError("The run changed nothing, so there is nothing for a pull request.");
  }

  const access = await resolveGitHubAccess(github);
  if (!access) {
    throw new NothingToDeliverError(`Set ACP_GITHUB_TOKEN to open pull requests. The work is on the branch ${workspace.branch}.`);
  }
  const { owner, name } = task.targetRepository;
  if (!(await hasRemote(workspace.repository, owner, name))) {
    throw new DeliveryRefusedError(
      `No remote of the workspace is ${owner}/${name}, so its code was not pushed there. The work is on the branch ${workspace.branch}.`
    );
  }

  const pulls = new PullsClient(access.client, owner, name);
  const existing = await pulls.findPullRequest(workspace.branch);
  if (existing) {
    return existing.html_url;
  }

  const base_branch =
    (run.metadata.base_branch as string | undefined) ??
    (await new RepositoryClient(access.client, owner, name).getDefaultBranch());
  await pushRunBranch({
    worktree: workspace,
    url: `${github.gitBaseUrl}/${owner}/${name}.git`,
    base_branch,
    authorization: `Basic ${Buffer.from(`x-access-token:${access.token}`).toString("base64")}`
  });
  const { title, body } = build_pull_request_text({
    task,
    run,
    branch: workspace.branch,
    evidence: await new EvidenceStore(redis).findById(evidenceBundleId),
    review: last_review?.decision,
    usage: await new UsageStore(redis).aggregateByRunId(run.id),
    withheld_files: workspace.withheld_files ?? []
  });
  const pull_request = await pulls.createPullRequest({
    title: redactSecrets(title),
    body: redactSecrets(body),
    head: workspace.branch,
    base: base_branch
  });
  return pull_request.html_url;
}
