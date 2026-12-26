import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { ApprovalRecord, HumanRequest, Run, Task } from "@acp/contracts";
import { createApp } from "../../apps/control-plane/src/app.ts";
import { createDependencyContainer, type DependencyContainer } from "../../apps/control-plane/src/server/dependency-container.ts";

const jobs = vi.hoisted(() => [] as Array<{ queue: string; run_id: string }>);

// A queue needs a real Redis, which these tests must not use.
vi.mock("../../packages/worker-queues/src/index.ts", async (original) => {
  const recording = (queue: string) => () => ({
    add: async (_name: string, data: { runId: string }) => jobs.push({ queue, run_id: data.runId })
  });
  return {
    ...(await original<object>()),
    createRunTaskQueue: recording("run-task"),
    createRemediationQueue: recording("remediation"),
    createCancelRunQueue: recording("cancel-run")
  };
});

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
    jobs.length = 0;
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
    expect(jobs).toEqual([{ queue: "cancel-run", run_id: "run-1" }]);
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
    expect(jobs).toEqual([{ queue: "cancel-run", run_id: "run-1" }]);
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

  it("allows cancel while running", async () => {
    const task = baseTask();
    const run = baseRun("running");
    await deps.runProjectionStore.save({
      run,
      task,
      adapterRunId: "adapter-1",
      evidenceBundleId: "e1",
      evidenceLevel: "sufficient",
      nextAction: "retry",
      workerSummary: "running",
      events: [],
      updatedAt: run.updatedAt
    });

    const response = await app.inject({
      method: "POST",
      url: "/runs/run-1/cancel"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().state).toBe("cancelled");
    expect(jobs).toEqual([{ queue: "cancel-run", run_id: "run-1" }]);
  });

  it("allows cancel while waiting_for_external_event", async () => {
    const task = baseTask();
    const run = baseRun("waiting_for_external_event");
    await deps.runProjectionStore.save({
      run,
      task,
      adapterRunId: "adapter-1",
      evidenceBundleId: "e1",
      evidenceLevel: "sufficient",
      nextAction: "retry",
      workerSummary: "waiting for adapter",
      events: [],
      updatedAt: run.updatedAt
    });

    const response = await app.inject({
      method: "POST",
      url: "/runs/run-1/cancel"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().state).toBe("cancelled");
    expect(jobs).toEqual([{ queue: "cancel-run", run_id: "run-1" }]);
  });

  it("invalidates approval on evidence hash mismatch and blocks resume", async () => {
    const task = baseTask();
    const run = baseRun("awaiting_approval", {
      kind: "approval",
      ref_id: "approval-inv-1"
    });
    await deps.runProjectionStore.save({
      run: {
        ...run,
        metadata: {
          evidence_hash: "hash-new",
          workerOutcome: { evidenceBundleId: "e1" }
        }
      },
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
      id: "approval-inv-1",
      task_id: task.id,
      run_id: run.id,
      risk_tier: "high",
      action_proposal: { action_type: "complete_run", summary: "complete", details: {} },
      evidence_bundle_id: "e1",
      evidence_hash: "hash-old",
      requested_human_action: "approve",
      status: "pending",
      created_at: new Date().toISOString(),
      audit_history: []
    };
    await deps.approvalStore.save(approval);

    const decide = await app.inject({
      method: "POST",
      url: "/approvals/approval-inv-1/decide",
      payload: { decision: "approve", decided_by: "human" }
    });
    expect(decide.statusCode).toBe(409);
    expect(decide.json().message).toContain("evidence changed");

    const updatedApproval = await deps.approvalStore.findById("approval-inv-1");
    expect(updatedApproval?.status).toBe("invalidated");

    const resume = await app.inject({
      method: "POST",
      url: "/runs/run-1/resume"
    });
    expect(resume.statusCode).toBe(409);
    expect(resume.json().message).toContain("still waiting");

    const projection = await deps.runProjectionStore.findByRunId("run-1");
    expect(projection?.events.some((event) => event.type === "approval_invalidated")).toBe(true);
  });

  it("survives control-plane restart between human request creation and respond", async () => {
    const redis = new MemoryRedis() as never;
    const deps1 = createDependencyContainer(redis);
    const app1 = createApp(deps1);
    await app1.ready();

    const task = baseTask();
    const run = baseRun("awaiting_human", {
      kind: "human",
      ref_id: "human-restart-1"
    });

    await deps1.runProjectionStore.save({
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
      id: "human-restart-1",
      task_id: task.id,
      run_id: run.id,
      kind: "clarification",
      question: "Need answer after restart",
      context_summary: "waiting",
      options: [{ id: "continue", label: "Continue" }],
      status: "open",
      created_at: new Date().toISOString()
    };
    await deps1.humanRequestStore.save(humanRequest);
    await app1.close();

    const deps2 = createDependencyContainer(redis);
    const app2 = createApp(deps2);
    await app2.ready();

    const listed = await app2.inject({
      method: "GET",
      url: "/human-requests?open=1"
    });
    expect(listed.statusCode).toBe(200);
    expect((listed.json() as HumanRequest[]).some((item) => item.id === "human-restart-1")).toBe(true);

    const fetched = await app2.inject({
      method: "GET",
      url: "/human-requests/human-restart-1"
    });
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json().status).toBe("open");

    // Use reject (no BullMQ enqueue) to prove respond remains durable after CP restart
    // without requiring a full Redis-compatible queue backend in this unit harness.
    const respond = await app2.inject({
      method: "POST",
      url: "/human-requests/human-restart-1/respond",
      payload: { action: "reject", responded_by: "human", comment: "cancel after restart" }
    });
    expect(respond.statusCode).toBe(200);
    expect(respond.json().state).toBe("cancelled");

    const projection = await deps2.runProjectionStore.findByRunId(run.id);
    expect(projection?.run.state).toBe("cancelled");
    expect(projection?.run.waiting).toBeUndefined();

    await app2.close();
  });

  it("defaults missing risk_tier to medium on GET /runs/:id", async () => {
    const task = baseTask();
    delete (task as { risk_tier?: string }).risk_tier;
    const run = baseRun("queued");
    delete (run as { risk_tier?: string }).risk_tier;

    await deps.runProjectionStore.save({
      run,
      task,
      adapterRunId: "adapter-1",
      evidenceBundleId: "e1",
      evidenceLevel: "sufficient",
      nextAction: "retry",
      workerSummary: "legacy",
      events: [],
      updatedAt: run.updatedAt
    });

    const response = await app.inject({
      method: "GET",
      url: "/runs/run-1"
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().risk_tier).toBe("medium");
  });

  it("expires approvals via list open sweep", async () => {
    const task = baseTask();
    const run = baseRun("awaiting_approval", {
      kind: "approval",
      ref_id: "approval-list-1",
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
    await deps.approvalStore.save({
      id: "approval-list-1",
      task_id: task.id,
      run_id: run.id,
      risk_tier: "high",
      action_proposal: { action_type: "complete_run", summary: "complete", details: {} },
      evidence_bundle_id: "e1",
      evidence_hash: "hash",
      requested_human_action: "approve",
      status: "pending",
      created_at: new Date(Date.now() - 60_000).toISOString(),
      expires_at: new Date(Date.now() - 1_000).toISOString(),
      audit_history: []
    });

    const response = await app.inject({
      method: "GET",
      url: "/approvals?open=1"
    });
    expect(response.statusCode).toBe(200);
    expect((response.json() as ApprovalRecord[]).every((item) => item.id !== "approval-list-1")).toBe(true);

    const projection = await deps.runProjectionStore.findByRunId("run-1");
    expect(projection?.run.state).toBe("escalated");
  });
});
