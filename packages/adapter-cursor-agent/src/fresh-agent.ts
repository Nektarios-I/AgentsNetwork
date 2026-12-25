import type { AdapterUsage } from "@acp/adapter-sdk";
import { extractUsage, loadCursorSdk, resolveModel } from "./cursor-sdk-client.ts";

export class FreshAgentTimeoutError extends Error {
  constructor(timeout_ms: number) {
    super(`The reviewing Cursor agent did not answer within ${timeout_ms} ms.`);
    this.name = "FreshAgentTimeoutError";
  }
}

/**
 * Asks a new agent that knows nothing of earlier conversations. Give it a copy of the files:
 * it can change them. The sandbox keeps its commands inside that folder and off the network;
 * where the sandbox is not supported, the SDK reports an error instead of running without it.
 */
export async function ask_fresh_agent(input: {
  apiKey: string;
  model?: string;
  cwd: string;
  prompt: string;
  timeout_ms: number;
}): Promise<{ text: string; usage?: AdapterUsage }> {
  const { Agent } = await loadCursorSdk();
  const agent = await Agent.create({
    apiKey: input.apiKey,
    model: resolveModel(input.model),
    local: { cwd: input.cwd, settingSources: [], sandboxOptions: { enabled: true } }
  });

  let timer: NodeJS.Timeout | undefined;
  try {
    const run = await agent.send(input.prompt);
    const result = await Promise.race([
      run.wait(),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), input.timeout_ms);
      })
    ]);
    if (!result) {
      await run.cancel().catch(() => undefined);
      throw new FreshAgentTimeoutError(input.timeout_ms);
    }
    if (result.status !== "finished") {
      throw new Error(`The reviewing Cursor agent ended with status "${result.status}".`);
    }
    return { text: result.result ?? "", usage: extractUsage(result) };
  } finally {
    clearTimeout(timer);
    await agent[Symbol.asyncDispose]?.();
  }
}
