import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

// CI calls the script this way. It once did nothing and reported success.
const run = (...args: string[]) => spawnSync(process.execPath, ["scripts/resolve-pnpm.mjs", ...args], { encoding: "utf8" });

it("runs pnpm and passes on its result", () => {
  expect(run("--version").stdout.trim()).toBe("10.12.4");
  expect(run("run", "no-such-script").status).not.toBe(0);
}, 60_000);
