import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { ApprovalRecord, HumanRequest, Run, Task } from "@acp/contracts";
import { createApp } from "../../apps/control-plane/src/app.ts";
import { createDependencyContainer, type DependencyContainer } from "../../apps/control-plane/src/server/dependency-container.ts";

class MemoryRedis {
  private readonly values = new Map<string, string>();
  private readonly zsets = new Map<string, Map<string, number>>();
  private readonly sets = new Map<string, Set<string>>();

  async set(key: string, value: string): Promise<"OK"> {
    this.values.set(key, value);
    return "OK";
  }

  async get(key: string): Promise<string | null> {
    return this.values.get(key) ?? null;
  }

  async zadd(key: string, score: number, member: string): Promise<number> {
    const set = this.zsets.get(key) ?? new Map<string, number>();
    set.set(member, score);
    this.zsets.set(key, set);
    return 1;
  }

  async zrevrange(key: string, start: number, stop: number): Promise<string[]> {
    const set = this.zsets.get(key) ?? new Map<string, number>();
    const ordered = [...set.entries()].sort((a, b) => b[1] - a[1]).map(([member]) => member);
    const end = stop < 0 ? ordered.length : stop + 1;
    return ordered.slice(start, end);
  }

  async sadd(key: string, member: string): Promise<number> {
    const set = this.sets.get(key) ?? new Set<string>();
    set.add(member);
    this.sets.set(key, set);
    return 1;
  }

  async smembers(key: string): Promise<string[]> {
    return [...(this.sets.get(key) ?? new Set<string>())];
  }
}

function baseTask(): Task {
  return {
    id: "task-1",
    objective: "demo",
    targetRepository: { owner: "o", name: "r" },
    workerAdapterId: "copilot-pr",
    policyProfile: "default-review-policy",
    risk_tier: "high",
    evidenceRequirements: [],
    constraints: [],
    metadata: {},
    createdAt: new Date().toISOString()
  };
}

function baseRun(state: Run["state"], waiting?: Run["waiting"]): Run {
  const now = new Date().toISOString();
  return {
    id: "run-1",
    taskId: "task-1",
    adapterId: "copilot-pr",
    state,
    currentAttempt: 0,
    risk_tier: "high",
    phase: state,
    actor: "human",
    cycle: 0,
    waiting,
    createdAt: now,
    updatedAt: now,
    metadata: {}
  };
}

describe("control-plane reliability hardening", () => {
  let app: FastifyInstance;
  let deps: DependencyContainer;

  beforeEach(async () => {
    deps = createDependencyContainer(new MemoryRedis() as never);
    app = createApp(deps);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it("expires pending approvals and escalates waiting runs", async () => {
    const task = baseTask();
    const run = baseRun("awaiting_approval", {
      kind: "approval",
      ref_id: "approval-1",
      reason: "expired"
    });
    await deps.runProjectionStore.save({
      run,
      task,
      adapterRunId: "adapter-1",
      evidenceBundleId: "e1",
      evidenceLevel: "sufficient",
      nextAction: "await_approval",
      workerSummary: "waiting",
      events: [],
      updatedAt: run.updatedAt
    });

    const approval: ApprovalRecord = {
      id: "approval-1",
      task_id: task.id,
      run_id: run.id,
      risk_tier: "high",
      action_proposal: { action_type: "complete_run", summary: "complete", details: {} },
      evidence_bundle_id: "e1",
      evidence_hash: "hash",
      requested_human_action: "approve",
      status: "pending",
      created_at: new Date(Date.now() - 60_000).toISOString(),
      expires_at: new Date(Date.now() - 5_000).toISOString(),
      audit_history: []
    };
    await deps.approvalStore.save(approval);

    const response = await app.inject({
      method: "POST",
      url: "/approvals/approval-1/decide",
      payload: { decision: "approve", decided_by: "human" }
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().message).toContain("expired");

    const updatedApproval = await deps.approvalStore.findById("approval-1");
    const updatedProjection = await deps.runProjectionStore.findByRunId("run-1");
    expect(updatedApproval?.status).toBe("expired");
    expect(updatedProjection?.run.state).toBe("escalated");
    expect(updatedProjection?.run.waiting).toBeUndefined();
  });

  it("expires human requests and escalates waiting runs", async () => {
    const task = baseTask();
    const run = baseRun("awaiting_human", {
      kind: "human",
      ref_id: "human-1",
      reason: "deadline"
    });
    await deps.runProjectionStore.save({
      run,
      task,
      adapterRunId: "adapter-1",
      evidenceBundleId: "e1",
      evidenceLevel: "sufficient",
      nextAction: "await_human",
      workerSummary: "waiting",
      events: [],
      updatedAt: run.updatedAt
    });

    const humanRequest: HumanRequest = {
      id: "human-1",
      task_id: task.id,
      run_id: run.id,
      kind: "clarification",
      question: "Need answer",
      context_summary: "waiting",
      options: [],
      status: "open",
      deadline: new Date(Date.now() - 5_000).toISOString(),
      created_at: new Date(Date.now() - 60_000).toISOString()
    };
    await deps.humanRequestStore.save(humanRequest);

    const response = await app.inject({
      method: "POST",
      url: "/human-requests/human-1/respond",
      payload: { action: "answer", answer_text: "go", responded_by: "human" }
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().message).toContain("status=expired");

    const updatedRequest = await deps.humanRequestStore.findById("human-1");
    const updatedProjection = await deps.runProjectionStore.findByRunId("run-1");
    expect(updatedRequest?.status).toBe("expired");
    expect(updatedProjection?.run.state).toBe("escalated");
  });

  it("allows cancel while awaiting_human", async () => {
    const task = baseTask();
    const run = baseRun("awaiting_human", {
      kind: "human",
      ref_id: "human-2"
    });
    await deps.runProjectionStore.save({
      run,
      task,
      adapterRunId: "adapter-1",
      evidenceBundleId: "e1",
      evidenceLevel: "sufficient",
      nextAction: "await_human",
      workerSummary: "waiting",
      events: [],
      updatedAt: run.updatedAt
    });

    const response = await app.inject({
      method: "POST",
      url: "/runs/run-1/cancel"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().state).toBe("cancelled");
  });

  it("blocks manual resume while the run is still waiting", async () => {
    const task = baseTask();
    const run = baseRun("awaiting_approval", {
      kind: "approval",
      ref_id: "approval-2"
    });
    await deps.runProjectionStore.save({
      run,
      task,
      adapterRunId: "adapter-1",
      evidenceBundleId: "e1",
      evidenceLevel: "sufficient",
      nextAction: "await_approval",
      workerSummary: "waiting",
      events: [],
      updatedAt: run.updatedAt
    });

    const response = await app.inject({
      method: "POST",
      url: "/runs/run-1/resume"
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().message).toContain("still waiting");
  });

  it("survives control-plane restart between approval creation and decide", async () => {
    const redis = new MemoryRedis() as never;
    const deps1 = createDependencyContainer(redis);
    const app1 = createApp(deps1);
    await app1.ready();

    const task = baseTask();
    const run = baseRun("awaiting_approval", {
      kind: "approval",
      ref_id: "approval-3"
    });

    await deps1.runProjectionStore.save({
      run,
      task,
      adapterRunId: "adapter-1",
      evidenceBundleId: "e1",
      evidenceLevel: "sufficient",
      nextAction: "await_approval",
      workerSummary: "waiting",
      events: [],
      updatedAt: run.updatedAt
    });

    const approval: ApprovalRecord = {
      id: "approval-3",
      task_id: task.id,
      run_id: run.id,
      risk_tier: "high",
      action_proposal: { action_type: "complete_run", summary: "complete", details: {} },
      evidence_bundle_id: "e1",
      evidence_hash: "hash",
      requested_human_action: "Approve",
      status: "pending",
      created_at: new Date(Date.now() - 60_000).toISOString(),
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      audit_history: []
    };
    await deps1.approvalStore.save(approval);

    // Simulate control-plane restart: new app + dependency container, same Redis.
    await app1.close();

    const deps2 = createDependencyContainer(redis);
    const app2 = createApp(deps2);
    await app2.ready();

    const response = await app2.inject({
      method: "POST",
      url: "/approvals/approval-3/decide",
      payload: { decision: "approve", decided_by: "human" }
    });

    expect(response.statusCode).toBe(200);
    const updatedProjection = await deps2.runProjectionStore.findByRunId(run.id);
    expect(updatedProjection?.run.state).toBe("completed");

    await app2.close();
  });

  it("allows cancel while awaiting_approval", async () => {
    const task = baseTask();
    const run = baseRun("awaiting_approval", {
      kind: "approval",
      ref_id: "approval-9"
    });
    await deps.runProjectionStore.save({
      run,
      task,
      adapterRunId: "adapter-1",
      evidenceBundleId: "e1",
      evidenceLevel: "sufficient",
      nextAction: "await_approval",
      workerSummary: "waiting",
      events: [],
      updatedAt: run.updatedAt
    });

    const response = await app.inject({
      method: "POST",
      url: "/runs/run-1/cancel"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().state).toBe("cancelled");
  });

  it("blocks manual resume when task snapshot is missing", async () => {
    const run = baseRun("queued");
    // Persist a projection with no `task` snapshot.
    await deps.runProjectionStore.save({
      run,
      adapterRunId: "adapter-1",
      evidenceBundleId: "e1",
      evidenceLevel: "sufficient",
      nextAction: "retry",
      workerSummary: "no task snapshot",
      events: [],
      updatedAt: run.updatedAt
    });

    const response = await app.inject({
      method: "POST",
      url: "/runs/run-1/resume"
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().message).toContain("Cannot resume without persisted task snapshot");
  });
});
