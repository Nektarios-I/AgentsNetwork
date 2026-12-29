import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/server.ts";

const run_script = vi.fn();
vi.mock("../src/cli-runner.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/cli-runner.ts")>()),
  runRepoScript: (...args: unknown[]) => run_script(...args)
}));

describe("check-in page", () => {
  let app: FastifyInstance;
  beforeEach(async () => {
    run_script.mockReset();
    run_script.mockResolvedValue({ command: "node", stdout: '{"needs_me":[]}', stderr: "", exitCode: 0 });
    app = await buildApp();
  });
  afterEach(() => app.close());

  it("is served and reads the check-in through the CLI", async () => {
    expect((await app.inject("/checkin.html")).statusCode).toBe(200);
    const response = await app.inject("/api/check-in?hours=12");
    expect(response.json()).toMatchObject({ ok: true, check_in: { needs_me: [] } });
    expect(run_script).toHaveBeenCalledWith("scripts/dev-cli.mjs", ["checkin", "--json", "--hours", "12"]);
  });

  it("opens a pull request again", async () => {
    const response = await app.inject({ method: "POST", url: "/api/runs/run-1/deliver" });
    expect(response.statusCode).toBe(200);
    expect(run_script).toHaveBeenCalledWith("scripts/dev-cli.mjs", ["queue", "deliver", "run-1"]);
  });

  it("refuses requests from other websites", async () => {
    for (const headers of [{ host: "evil.example" }, { host: "localhost:3080", origin: "https://evil.example" }]) {
      const response = await app.inject({ method: "POST", url: "/api/approvals/a1/decide", headers, payload: { decision: "approve" } });
      expect(response.statusCode).toBe(403);
    }
    expect(run_script).not.toHaveBeenCalled();
  });
});
