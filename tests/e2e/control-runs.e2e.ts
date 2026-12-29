import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { worker } from "./support/fake-worker.ts";
import { RIGHT, approve, requestChanges, startLoop, write, type Loop } from "./support/loop-harness.ts";

vi.mock("../../apps/worker/src/adapters/resolve-adapter.ts", async () =>
  (await import("./support/fake-worker.ts")).fakeAdapterModule
);

let loop: Loop;
beforeEach(async () => {
  loop = await startLoop();
}, 30_000);
afterEach(() => loop.close());

describe("finished runs stay finished (H1)", () => {
  it("ignores later pull request and Cursor events", async () => {
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(approve);
    const run_id = await loop.submit();
    await loop.drain();
    expect((await loop.run(run_id)).run.state).toBe("completed");

    const pull_request = { number: 7, title: "x", state: "open", html_url: "https://github.com/acme/demo/pull/7" };
    await loop.deliver("sync-events", { runId: run_id, source: "github", eventType: "pull_request", action: "opened", payload: { pull_request } });
    expect((await loop.run(run_id)).run.state).toBe("completed");
    await loop.deliver("sync-events", { runId: run_id, source: "cursor", eventType: "finished", payload: { runId: run_id, status: "error" } });
    await loop.drain();
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 60_000);

  it("refuses an illegal state change at the store, whoever asks", async () => {
    const run_id = await loop.submit();
    await loop.post(`/runs/${run_id}/cancel`);
    const projection = await loop.run(run_id);
    const revived = { ...projection, run: { ...projection.run, state: "running" as const } };
    await expect(loop.deps.runProjectionStore.save(revived)).rejects.toThrow("cancelled -> running");
  }, 30_000);
});

describe("approval constraints (H6)", () => {
  it("refuses constraints, because nothing runs after an approval", async () => {
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(approve);
    const run_id = await loop.submit({ risk_tier: "high" });
    await loop.drain();
    const approval_id = (await loop.run(run_id)).run.waiting!.ref_id;
    const refused = await loop.post(`/approvals/${approval_id}/decide`, {
      decision: "approve_with_constraints",
      constraints: { read_only_mode: true }
    });
    expect(refused.status).toBe(400);
    expect(refused.body.message).toContain("request_changes");
    expect((await loop.run(run_id)).run.state).toBe("awaiting_approval");
    expect((await loop.post(`/approvals/${approval_id}/decide`, { decision: "approve" })).body.state).toBe("completed");
  }, 60_000);
});

describe("work is never submitted twice", () => {
  it("continues with finished work when ACP failed afterwards", async () => {
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(approve);
    // Every delivery of the job fails, not only the first.
    let failures = 3;
    worker.before_return = (step) => {
      if (step === "references" && failures-- > 0) {
        throw new Error("lost connection");
      }
    };
    const run_id = await loop.submit();
    await loop.drain().catch(() => undefined);
    expect((await loop.run(run_id)).run.state).toBe("failed");
    expect((await loop.post(`/runs/${run_id}/resume`)).status).toBe(200);
    await loop.drain();
    expect(worker.submissions).toHaveLength(1);
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 60_000);

  it("stops when it cannot know whether the work was submitted, until the user resumes", async () => {
    const run_id = await loop.submit();
    const { task } = await loop.run(run_id);
    let interrupted = "";
    worker.before_return = async (step) => {
      if (step === "submit") {
        interrupted ||= await loop.redis.get(`run-projection:${run_id}`);
      }
    };
    worker.edits = [write(RIGHT), write(RIGHT)];
    loop.verdicts.push(approve, approve);
    const job = { runId: run_id, taskId: task!.id, task };
    await loop.deliver("run-task", job);
    // ACP stopped at that moment, and the queue delivers the job again.
    await loop.redis.set(`run-projection:${run_id}`, interrupted);
    await loop.deliver("run-task", job);
    expect(worker.submissions).toHaveLength(1);
    const stopped = await loop.run(run_id);
    expect(stopped.run.state).toBe("failed");
    expect(stopped.workerSummary).toContain("resume");

    await loop.post(`/runs/${run_id}/resume`);
    await loop.drain();
    expect(worker.submissions).toHaveLength(2);
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 60_000);

  it("sends a fix request once when its job is delivered twice", async () => {
    worker.edits = [write(RIGHT), write(`${RIGHT}// fixed\n`)];
    loop.verdicts.push(requestChanges(), approve);
    const run_id = await loop.submit();
    const { task } = await loop.run(run_id);
    await loop.deliver("run-task", { runId: run_id, taskId: task!.id, task });
    const { adapterRunId } = await loop.run(run_id);
    const job = { runId: run_id, taskId: task!.id, task, adapterRunId, instructions: "Fix it", attempt: 0 };
    await loop.deliver("remediation", job);
    await loop.deliver("remediation", job);
    expect(worker.followups).toHaveLength(1);
    await loop.drain();
    expect(worker.followups).toHaveLength(1);
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 60_000);

  it("refuses to resume a run that is still working", async () => {
    worker.state = "running";
    const run_id = await loop.submit();
    const { task } = await loop.run(run_id);
    await loop.deliver("run-task", { runId: run_id, taskId: task!.id, task });
    expect((await loop.post(`/runs/${run_id}/resume`)).status).toBe(409);
  }, 60_000);
});
