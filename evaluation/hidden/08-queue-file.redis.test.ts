import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { startLoop, type Loop } from "../e2e/support/loop-harness.ts";

let loop: Loop;
let folder: string;
beforeEach(async () => {
  loop = await startLoop();
  await loop.app.listen({ port: 0, host: "127.0.0.1" });
  folder = mkdtempSync(join(tmpdir(), "acp-file-"));
});
afterEach(async () => {
  await loop.close();
  rmSync(folder, { recursive: true, force: true });
});

const task = (more: object = {}) => ({ objective: "x", acceptance_commands: ["node test.js"], owner: "acme", repo: "demo", ...more });
type Entry = { id: string; after?: string; task: { objective: string; acceptance_commands: string[]; protected_paths?: string[] } };

async function cli(...args: string[]) {
  const url = `http://127.0.0.1:${(loop.app.server.address() as AddressInfo).port}`;
  const child = spawn(process.execPath, ["scripts/dev-cli.mjs", "queue", "add", ...args, "--base-url", url]);
  let [out, err] = ["", ""];
  child.stdout.on("data", (chunk) => (out += chunk));
  child.stderr.on("data", (chunk) => (err += chunk));
  const code = await new Promise((done) => child.on("close", done));
  return { code, out, err };
}
const add_file = (content: unknown) => {
  const path = join(folder, "my tasks.json");
  writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
  return cli("--file", path);
};
const queue = async (): Promise<Entry[]> => loop.get("/queue");

it("adds all tasks in order and connects them", async () => {
  const { body: old } = await loop.post("/queue", task({ objective: "old" }));
  const names = Array.from({ length: 12 }, (_, index) => `task ${index}`);
  const { code, out, err } = await add_file(
    names.map((objective, index) =>
      task({ objective, key: `k${index}`, after: index === 0 ? old.id : index === 5 ? "k2" : undefined, protected_paths: ["test.js"] })
    )
  );
  expect(code, err).toBe(0);
  const entries = await queue();
  expect(entries.map((entry) => entry.task.objective)).toEqual(["old", ...names]);
  expect(entries[1]).toMatchObject({ after: old.id, task: { protected_paths: ["test.js"] } });
  expect(entries[6]!.after).toBe(entries[3]!.id);
  expect((JSON.parse(out) as Entry[]).map(({ id }) => id)).toEqual(entries.slice(1).map(({ id }) => id));
});

it.each([
  ["an invalid last task", [task(), task(), task({ objective: "" })], "objective"],
  ["an unknown field", [task(), task({ acceptance_command: "x" })], "acceptance_command"],
  ["an unknown policy", [task(), task({ policy: "no-such-policy" })], "no-such-policy"],
  ["an unknown prerequisite", [task(), task({ after: "nothing" })], "nothing"],
  ["a later prerequisite", [task({ key: "one", after: "two" }), task({ key: "two" })], "two"],
  ["itself as prerequisite", [task({ key: "one", after: "one" })], "one"],
  ["the same key twice", [task({ key: "same" }), task({ key: "same" })], "same"],
  ["an object instead of an array", { tasks: [] }, "array"],
  ["broken JSON", "[{", ""]
])("adds nothing with %s", async (_name, content, reason) => {
  const { code, err } = await add_file(content);
  expect(code).toBe(1);
  expect(err.toLowerCase()).toContain(reason);
  expect(await queue()).toEqual([]);
});

it("reports a missing file, and still adds a single task", async () => {
  expect((await cli("--file", join(folder, "none.json"))).code).toBe(1);
  expect((await cli("-o", "one", "--accept", "node test.js", "--owner", "acme", "--repo", "demo")).code).toBe(0);
  expect((await queue()).map((entry) => entry.task.objective)).toEqual(["one"]);
});
