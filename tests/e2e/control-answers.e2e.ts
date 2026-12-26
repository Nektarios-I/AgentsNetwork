import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { worker } from "./support/fake-worker.ts";
import { RIGHT, WRONG, approve, escalate, startLoop, write, type Loop } from "./support/loop-harness.ts";

vi.mock("../../apps/worker/src/adapters/resolve-adapter.ts", async () =>
  (await import("./support/fake-worker.ts")).fakeAdapterModule
);

let loop: Loop;
beforeEach(async () => {
  loop = await startLoop();
}, 30_000);
afterEach(() => loop.close());

/** A run whose reviewer asks the user something. */
async function askedRun(question = "Should empty input be an error?") {
  worker.edits = [write(RIGHT)];
  loop.verdicts.push(escalate(question));
  const run_id = await loop.submit();
  await loop.drain();
  const { run } = await loop.run(run_id);
  expect(run.state).toBe("awaiting_human");
  return { run_id, request_id: run.waiting!.ref_id };
}

const respond = (request_id: string, payload: object) =>
  loop.post(`/human-requests/${request_id}/respond`, { action: "answer", ...payload });

describe("answers have an effect (C5)", () => {
  it("gives the answer to the next worker and reviewer cycle", async () => {
    const { run_id, request_id } = await askedRun();
    loop.verdicts.push(approve);
    expect((await respond(request_id, { answer_text: "Treat empty input as zero" })).status).toBe(200);
    await loop.drain();

    expect(worker.followups).toHaveLength(1);
    expect(worker.followups[0]).toContain("Treat empty input as zero");
    expect(worker.followups[0]).toContain("Should empty input be an error?");
    const [trusted] = loop.prompts[1]!.split("<untrusted-evidence");
    expect(trusted).toContain("Treat empty input as zero");
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 60_000);

  it("can test and review again without new work", async () => {
    const { run_id, request_id } = await askedRun();
    loop.verdicts.push(approve);
    await respond(request_id, { selected_option_id: "continue", answer_text: "No, it is fine" });
    await loop.drain();
    expect(worker.followups).toHaveLength(0);
    expect(loop.prompts[1]).toContain("No, it is fine");
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 60_000);

  it("cancels when the cancel option is chosen", async () => {
    const { run_id, request_id } = await askedRun();
    expect((await respond(request_id, { selected_option_id: "cancel" })).body.state).toBe("cancelled");
    await loop.drain();
    expect((await loop.run(run_id)).run.state).toBe("cancelled");
    expect(worker.followups).toHaveLength(0);
    expect(loop.prompts).toHaveLength(1);
  }, 60_000);

  it("does not ask an answered question again, and says why it stopped", async () => {
    const { run_id, request_id } = await askedRun();
    loop.verdicts.push(escalate("Should empty input be an error?"));
    await respond(request_id, { answer_text: "Treat it as zero" });
    await loop.drain();
    const projection = await loop.run(run_id);
    expect(projection.run.state).toBe("failed");
    expect(projection.workerSummary).toContain("already answered");
    expect((await loop.get("/attention")).count).toBe(0);
  }, 60_000);

  it("allows more fix cycles after an answer at the cycle limit", async () => {
    worker.edits = Array.from({ length: 7 }, (_, index) => write(`${WRONG}// ${index}\n`));
    const run_id = await loop.submit();
    await loop.drain();
    const { run } = await loop.run(run_id);
    expect(run.state).toBe("awaiting_human");
    const before = worker.followups.length;
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(approve);
    await respond(run.waiting!.ref_id, { answer_text: "Use the plus sign" });
    await loop.drain();
    expect(worker.followups).toHaveLength(before + 1);
    expect((await loop.run(run_id)).run.state).toBe("completed");
  }, 90_000);

  it("rejects an unknown option and a second answer", async () => {
    const { request_id } = await askedRun();
    expect((await respond(request_id, { selected_option_id: "nope" })).status).toBe(400);
    const answers = await Promise.all([
      respond(request_id, { answer_text: "Zero" }),
      respond(request_id, { answer_text: "Zero" })
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    loop.verdicts.push(approve);
    await loop.drain();
    expect(worker.followups).toHaveLength(1);
  }, 60_000);

  it("gives the comment of a rejected approval to the worker and the reviewer", async () => {
    worker.edits = [write(RIGHT)];
    loop.verdicts.push(approve, approve);
    const run_id = await loop.submit({ risk_tier: "high" });
    await loop.drain();
    const { run } = await loop.run(run_id);
    expect(run.state).toBe("awaiting_approval");
    await loop.post(`/approvals/${run.waiting!.ref_id}/decide`, { decision: "request_changes", comment: "Add a comment line" });
    await loop.drain();
    expect(worker.followups[0]).toContain("Add a comment line");
    expect(loop.prompts[1]).toContain("Add a comment line");
  }, 60_000);
});
