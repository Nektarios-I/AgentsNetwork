// Stands in for the `claude` command. FAKE_CLAUDE_DIR holds one file per expected call.
import { appendFileSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const folder = process.env.FAKE_CLAUDE_DIR;
const args = process.argv.slice(2);
if (args[0] === "auth") {
  const file = join(folder, "auth.json");
  console.log(existsSync(file) ? readFileSync(file, "utf8") : JSON.stringify({ loggedIn: true, authMethod: "claude.ai", subscriptionType: "pro" }));
  process.exit(0);
}

const after = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const prompt = readFileSync(0, "utf8");
appendFileSync(join(folder, "calls.jsonl"), `${JSON.stringify({ args, prompt, cwd: process.cwd(), env: process.env })}\n`);
const next = readdirSync(folder).filter((name) => name.startsWith("step-")).sort()[0];
const step = next ? JSON.parse(readFileSync(join(folder, next), "utf8")) : {};
if (next) {
  rmSync(join(folder, next));
}

const session_id = after("--resume") ?? after("--session-id") ?? "fresh";
const say = (message) => console.log(typeof message === "string" ? message : JSON.stringify({ session_id, ...message }));
say({ type: "system", subtype: "init", apiKeySource: step.api_key_source ?? "none", model: "claude-test-1", cwd: process.cwd() });
for (const [file, text] of Object.entries(step.edits ?? {})) {
  writeFileSync(join(process.cwd(), file), text);
}
for (const message of step.messages ?? []) {
  say(message);
}
if (step.limit_ms) {
  say({ type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: Math.ceil((Date.now() + step.limit_ms) / 1000) } });
}
await new Promise((done) => setTimeout(done, step.delay_ms ?? 0));
appendFileSync(join(folder, "finished"), "x");
if (step.result !== null) {
  say({
    type: "result",
    subtype: "success",
    is_error: false,
    result: "Done.",
    total_cost_usd: 0.25,
    modelUsage: { "claude-test-1": { inputTokens: 10, outputTokens: 5, cacheReadInputTokens: 80, cacheCreationInputTokens: 5 } },
    permission_denials: [],
    ...step.result
  });
}
process.exitCode = step.exit_code ?? (step.result?.is_error ? 1 : 0);
