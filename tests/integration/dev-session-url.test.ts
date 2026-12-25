import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";
import { sessionBaseUrl } from "../../scripts/dev-session.mjs";

const session = (pid: number) => ({ httpHost: "127.0.0.1", httpPort: 3999, processes: { "control-plane": { pid } } });

it("uses the address of a dev session only while its control plane runs", () => {
  const ended = spawnSync(process.execPath, ["-e", "0"]).pid;
  expect(sessionBaseUrl(session(process.pid))).toBe("http://127.0.0.1:3999");
  expect(sessionBaseUrl(session(ended))).toBeUndefined();
  expect(sessionBaseUrl(null)).toBeUndefined();
});
