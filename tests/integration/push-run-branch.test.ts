import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { pushRunBranch } from "../../packages/evidence/src/index.ts";

it("sends the token to the Git server, and leaves it out of the error", async () => {
  const repository = mkdtempSync(join(tmpdir(), "acp-push-"));
  const seen: Array<string | undefined> = [];
  const server = createServer((request, response) => {
    seen.push(request.headers.authorization);
    response.writeHead(403).end();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    execFileSync("git", ["init", "-q"], { cwd: repository });
    const push = pushRunBranch({
      worktree: { repository, branch: "acp/run-1", base_commit: "HEAD" },
      url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/acme/demo.git`,
      base_branch: "main",
      authorization: "Basic made-up-value"
    });
    const error = await push.then(() => undefined, (reason: Error) => reason);
    expect(seen[0]).toBe("Basic made-up-value");
    expect(error?.message).toContain("403");
    expect(String(error)).not.toContain("made-up-value");
  } finally {
    server.closeAllConnections();
    server.close();
    rmSync(repository, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}, 30_000);
