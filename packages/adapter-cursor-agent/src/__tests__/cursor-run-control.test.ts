import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ExecutionContext } from "@acp/contracts";
import { CursorAgentAdapter } from "../cursor-agent.adapter.ts";

/** Stands in for the Cursor SDK: a run ends when its agent is disposed, as local runs do. */
const sdk = vi.hoisted(() => {
  const state = { runs: [] as any[], disposed: 0, cancelled_by_id: [] as string[], cancel_error: undefined as Error | undefined };
  const send = async () => {
    let finish: (value: unknown) => void = () => undefined;
    const done = new Promise((resolve) => (finish = resolve));
    const run: any = {
      id: `run-${state.runs.length + 1}`,
      status: "running",
      supports: () => true,
      wait: () => done,
      end: (status: string) => {
        run.status = status;
        finish({ id: run.id, status });
      },
      cancel: async () => run.end("cancelled")
    };
    state.runs.push(run);
    return run;
  };
  const agent = () => ({
    agentId: "agent-1",
    send,
    [Symbol.asyncDispose]: async () => {
      state.disposed += 1;
      state.runs.filter(({ status }) => status === "running").forEach((run) => run.end("error"));
    }
  });
  return {
    state,
    Agent: {
      create: async () => agent(),
      resume: async () => agent(),
      getRun: async (id: string) => state.runs.find((run) => run.id === id),
      cancelRun: async (id: string) => {
        if (state.cancel_error) {
          throw state.cancel_error;
        }
        state.cancelled_by_id.push(id);
      }
    }
  };
});
vi.mock("@cursor/sdk", () => ({ Agent: sdk.Agent }));

const context: ExecutionContext = {
  taskId: "task-1",
  runId: "run-1",
  adapterId: "cursor-agent",
  repository: { owner: "acme", name: "demo" },
  workingDirectory: "/workspace",
  environment: { objective: "Do it" },
  evidenceRequirements: []
};
const cursor = (recordStore?: any) =>
  new CursorAgentAdapter({ mode: "live", apiKey: "not-a-real-key", runtime: "local", workspaceRoot: ".", recordStore });

beforeEach(() => {
  Object.assign(sdk.state, { runs: [], disposed: 0, cancelled_by_id: [], cancel_error: undefined });
});

describe("cursor-agent", () => {
  it("keeps the agent open until its run has finished", async () => {
    const adapter = cursor();
    const { adapterRunId } = await adapter.submitTask(context);
    expect(sdk.state.disposed).toBe(0);
    expect((await adapter.getStatus(adapterRunId)).state).toBe("running");
    sdk.state.runs[0].end("finished");
    await vi.waitFor(() => expect(sdk.state.disposed).toBe(1));
    expect((await adapter.getStatus(adapterRunId)).state).toBe("completed");
  });

  it("returns from a follow-up while it runs, so that it can be cancelled", async () => {
    const adapter = cursor();
    const { adapterRunId } = await adapter.submitTask(context);
    sdk.state.runs[0].end("finished");
    await adapter.sendFollowup(adapterRunId, "Fix it");
    expect((await adapter.getStatus(adapterRunId)).state).toBe("running");
    expect(await adapter.cancel(adapterRunId)).toMatchObject({ stopped: true });
    expect(sdk.state.runs[1].status).toBe("cancelled");
    expect((await adapter.getStatus(adapterRunId)).state).toBe("cancelled");
  });

  it("asks the provider when the run was started by another process, and says when that fails", async () => {
    const record = { adapterRunId: "r", cursorAgentId: "agent-9", cursorRunId: "run-9", runtime: "local" };
    const adapter = cursor({ get: async () => record, save: async () => undefined });
    expect(await adapter.cancel("r")).toMatchObject({ stopped: true });
    expect(sdk.state.cancelled_by_id).toEqual(["run-9"]);
    sdk.state.cancel_error = new Error("not running here");
    const refused = await adapter.cancel("r");
    expect(refused.stopped).toBe(false);
    expect(refused.message).toContain("not running here");
  });
});
