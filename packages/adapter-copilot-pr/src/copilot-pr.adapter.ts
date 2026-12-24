import { randomUUID } from "node:crypto";
import type { AdapterCancelResult, AdapterFollowupContext, AgentAdapter, AdapterHealthResult, AdapterSubmissionResult, AdapterStatusResult } from "@acp/adapter-sdk";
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
      authMethod: "pat",
      token,
      baseUrl: process.env.ACP_GITHUB_API_BASE_URL
    })
  };
}

function mergeFollowupContext(record: CopilotRunRecord, context?: AdapterFollowupContext): CopilotRunRecord {
  if (!context?.github) {
    return record;
  }

  return {
    ...record,
    owner: record.owner ?? context.github.owner,
    repo: record.repo ?? context.github.repo,
    issueNumber: record.issueNumber ?? context.github.issueNumber,
    prNumber: record.prNumber ?? context.github.prNumber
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

  private async loadRecord(adapterRunId: string): Promise<CopilotRunRecord | undefined> {
    if (this.options.recordStore) {
      const stored = await this.options.recordStore.get(adapterRunId);
      if (stored) {
        return { ...stored, state: stored.state ?? "submitted" };
      }
    }

    return runRecords.get(adapterRunId);
  }

  private async persistRecord(record: CopilotRunRecord): Promise<void> {
    runRecords.set(record.adapterRunId, record);

    if (this.options.recordStore) {
      await this.options.recordStore.save({
        ...record,
        adapterId: "copilot-pr"
      });
    }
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
      await this.persistRecord(record);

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

    await this.persistRecord({
      adapterRunId,
      owner: context.repository.owner,
      repo: context.repository.name,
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
    const record = await this.loadRecord(adapterRunId);

    if (this.options.mode === "live" && record?.issueNumber && this.options.githubClient) {
      const owner = record.owner;
      const repo = record.repo;
      if (owner && repo) {
        const issuesClient = new IssuesClient(this.options.githubClient, owner, repo);
        const issue = (await issuesClient.getIssue(record.issueNumber)) as { state?: string; title?: string };
        const prStatus = mapPrStatus(issue.state ?? record.state, record.issueNumber);

        return {
          state: prStatus.state,
          summary: `GitHub issue #${record.issueNumber}${issue.title ? `: ${issue.title}` : ""}`
        };
      }
    }

    if (this.options.mode === "stub") {
      return { state: "completed", summary: `Simulated Copilot run ${adapterRunId} (stub mode)` };
    }

    return {
      state: "running",
      summary: `Tracking Copilot run ${adapterRunId} (${this.options.mode} mode)`
    };
  }

  async collectReferences(adapterRunId: string): Promise<string[]> {
    const record = await this.loadRecord(adapterRunId);
    const references = [`copilot:${adapterRunId}`];

    if (record?.issueUrl) {
      references.push(record.issueUrl);
    }

    if (record?.issueNumber) {
      references.push(`github:issue:${record.issueNumber}`);
    }

    return references;
  }

  async sendFollowup(adapterRunId: string, instructions: string, context?: AdapterFollowupContext): Promise<void> {
    const existing = (await this.loadRecord(adapterRunId)) ?? { adapterRunId, state: "submitted" };
    const record = mergeFollowupContext(existing, context);
    const body = formatCopilotRemediationComment(instructions);

    if (
      this.options.mode === "live" &&
      this.options.githubClient &&
      record.owner &&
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
      await this.persistRecord(record);
      return;
    }

    record.lastFollowupAt = new Date().toISOString();
    record.lastFollowupMode = "stub";
    record.lastFollowupPreview = body.slice(0, 200);
    await this.persistRecord(record);
  }

  async cancel(_adapterRunId: string): Promise<AdapterCancelResult> {
    return {
      stopped: false,
      message: "ACP cannot stop Copilot. Stop its session, or close its issue or pull request, on GitHub."
    };
  }

  normalizeEvent(event: unknown): Record<string, unknown> {
    return { adapter: "copilot-pr", event };
  }
}
