import { beforeEach, expect, it, vi } from "vitest";
import { ask_fresh_agent } from "../fresh-agent.ts";

const sdk = vi.hoisted(() => ({ created: [] as any[], disposed: 0, cancelled: 0, wait: async (): Promise<any> => ({}) }));
vi.mock("@cursor/sdk", () => ({
  Agent: {
    create: async (options: unknown) => {
      sdk.created.push(options);
      return {
        send: async () => ({ wait: () => sdk.wait(), cancel: async () => void (sdk.cancelled += 1) }),
        [Symbol.asyncDispose]: async () => void (sdk.disposed += 1)
      };
    }
  }
}));

const input = { apiKey: "not-a-real-key", model: "some-model", cwd: "/copy", prompt: "Review", timeout_ms: 50 };
beforeEach(() => Object.assign(sdk, { created: [], disposed: 0, cancelled: 0 }));

it("asks a new agent in a sandbox, without the user's or the project's settings", async () => {
  sdk.wait = async () => ({ status: "finished", result: "{}" });
  expect((await ask_fresh_agent(input)).text).toBe("{}");
  expect(sdk.created).toHaveLength(1);
  expect(sdk.created[0]).toMatchObject({
    model: { id: "some-model" },
    local: { cwd: "/copy", settingSources: [], sandboxOptions: { enabled: true } }
  });
  expect(sdk.created[0].agentId).toBeUndefined();
  expect(sdk.disposed).toBe(1);
});

it("stops an agent that does not answer, and reports one that failed", async () => {
  sdk.wait = () => new Promise(() => undefined);
  await expect(ask_fresh_agent(input)).rejects.toThrow("50 ms");
  expect(sdk).toMatchObject({ cancelled: 1, disposed: 1 });
  sdk.wait = async () => ({ status: "error" });
  await expect(ask_fresh_agent(input)).rejects.toThrow('"error"');
  expect(sdk.disposed).toBe(2);
});
