import { randomUUID } from "node:crypto";
import type { AgentAdapter, AdapterHealthResult, AdapterSubmissionResult, AdapterStatusResult } from "@acp/adapter-sdk";
import type { ExecutionContext, Task } from "@acp/contracts";
import { createGitHubClientFromConfig, IssuesClient, PullsClient } from "@acp/github-integration";
import type { CopilotPrAdapterOptions, CopilotRunRecord } from "./adapter-options.ts";
import { buildCopilotIssueDispatch } from "./issue-dispatcher.ts";
import { copilotPrManifest } from "./manifest.ts";
import { mapPrStatus } from "./pr-monitor.ts";
import { formatCopilotRemediationComment } from "./remediation-comment.ts";

const runRecords = new Map<string, CopilotRunRecord>();

function defaultOptions(): CopilotPrAdapterOptions {
  const token = process.env.ACP_GITHUB_TOKEN?.trim();
  const mode = token ? "live" : "stub";

  return {
    mode,
    githubClient: createGitHubClientFromConfig({
      mode,
      token,
      baseUrl: process.env.ACP_GITHUB_API_BASE_URL
    })
  };
}

/**
 * Copilot PR adapter with live GitHub issue dispatch when ACP_GITHUB_TOKEN is set.
 * Falls back to structured stub execution when credentials are absent.
 */
export class CopilotPrAdapter implements AgentAdapter {
  private readonly options: CopilotPrAdapterOptions;

  constructor(options: CopilotPrAdapterOptions = defaultOptions()) {
    this.options = options;
  }

  manifest() {
    return copilotPrManifest;
  }

  async healthCheck(): Promise<AdapterHealthResult> {
    if (this.options.mode === "live") {
      return {
        healthy: true,
        message: "Copilot PR adapter is configured for live GitHub dispatch."
      };
    }

    return {
      healthy: true,
      message: "Copilot PR adapter is in stub mode — set ACP_GITHUB_TOKEN for live GitHub dispatch."
    };
  }

  async submitTask(context: ExecutionContext): Promise<AdapterSubmissionResult> {
    const adapterRunId = `copilot-run-${randomUUID()}`;

    if (this.options.mode === "live" && this.options.githubClient) {
      const task: Task = {
        id: context.taskId,
        objective: context.environment.objective ?? "Agent Control Plane task",
        targetRepository: context.repository,
        workerAdapterId: context.adapterId,
        policyProfile: context.environment.policyProfile ?? "default-review-policy",
        evidenceRequirements: context.evidenceRequirements,
        constraints: [],
        metadata: {},
        instructions: context.environment.instructions
      };
      const dispatch = buildCopilotIssueDispatch(task, context.runId);

      const issuesClient = new IssuesClient(
        this.options.githubClient,
        context.repository.owner,
        context.repository.name
      );
      const issue = await issuesClient.createIssue(dispatch.title, dispatch.body);

      const record: CopilotRunRecord = {
        adapterRunId,
        owner: context.repository.owner,
        repo: context.repository.name,
        issueNumber: issue.number,
        issueUrl: issue.html_url,
        state: issue.state
      };
      runRecords.set(adapterRunId, record);

      return {
        adapterRunId,
        state: "submitted",
        externalIds: {
          github_issue: String(issue.number),
          github_issue_url: issue.html_url
        },
        metadata: {
          repository: {
            owner: context.repository.owner,
            name: context.repository.name,
            ref: context.repository.ref || "HEAD"
          },
          taskId: context.taskId,
          runId: context.runId,
          adapterId: context.adapterId,
          initiatedAt: new Date().toISOString(),
          mode: "live"
        },
        isSynchronous: false
      };
    }

    runRecords.set(adapterRunId, {
      adapterRunId,
      state: "submitted"
    });

    return {
      adapterRunId,
      state: "submitted",
      externalIds: {
        internal_run: adapterRunId
      },
      metadata: {
        repository: {
          owner: context.repository.owner,
          name: context.repository.name,
          ref: context.repository.ref || "HEAD"
        },
        taskId: context.taskId,
        runId: context.runId,
        adapterId: context.adapterId,
        initiatedAt: new Date().toISOString(),
        mode: "stub"
      },
      isSynchronous: false
    };
  }

  async getStatus(adapterRunId: string): Promise<AdapterStatusResult> {
    const record = runRecords.get(adapterRunId);

    if (this.options.mode === "live" && record?.issueNumber && this.options.githubClient) {
      const repository = record.issueUrl?.match(/github\.com\/([^/]+)\/([^/]+)\//);
      if (repository) {
        const issuesClient = new IssuesClient(this.options.githubClient, repository[1], repository[2]);
        const issue = (await issuesClient.getIssue(record.issueNumber)) as { state?: string; title?: string };
        const prStatus = mapPrStatus(issue.state ?? record.state, record.issueNumber);

        return {
          state: prStatus.state,
          summary: `GitHub issue #${record.issueNumber}${issue.title ? `: ${issue.title}` : ""}`
        };
      }
    }

    return {
      state: "running",
      summary: `Tracking Copilot run ${adapterRunId} (${this.options.mode} mode)`
    };
  }

  async collectReferences(adapterRunId: string): Promise<string[]> {
    const record = runRecords.get(adapterRunId);
    const references = [`copilot:${adapterRunId}`];

    if (record?.issueUrl) {
      references.push(record.issueUrl);
    }

    if (record?.issueNumber) {
      references.push(`github:issue:${record.issueNumber}`);
    }

    return references;
  }

  async sendFollowup(adapterRunId: string, instructions: string): Promise<void> {
    const record = runRecords.get(adapterRunId);
    const body = formatCopilotRemediationComment(instructions);

    if (
      this.options.mode === "live" &&
      this.options.githubClient &&
      record?.owner &&
      record.repo
    ) {
      if (record.prNumber) {
        const pullsClient = new PullsClient(this.options.githubClient, record.owner, record.repo);
        await pullsClient.createReviewComment(record.prNumber, body);
      } else if (record.issueNumber) {
        const issuesClient = new IssuesClient(this.options.githubClient, record.owner, record.repo);
        await issuesClient.createComment(record.issueNumber, body);
      } else {
        throw new Error(`Copilot adapter run ${adapterRunId} has no GitHub issue or PR reference for live follow-up.`);
      }

      record.lastFollowupAt = new Date().toISOString();
      record.lastFollowupMode = "live";
      record.lastFollowupPreview = body.slice(0, 200);
      return;
    }

    if (record) {
      record.lastFollowupAt = new Date().toISOString();
      record.lastFollowupMode = "stub";
      record.lastFollowupPreview = body.slice(0, 200);
    }
  }

  async cancel(_adapterRunId: string): Promise<void> {
    return;
  }

  normalizeEvent(event: unknown): Record<string, unknown> {
    return { adapter: "copilot-pr", event };
  }
}
