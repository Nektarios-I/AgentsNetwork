import { execFile } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";

// Each case starts a Node process, which can take seconds on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

const ROOT = resolve(__dirname, "..", "..");
const ADAPTER_IDS = ["copilot-pr", "cursor-agent", "aider", "claude-code", "gemini-cli", "continue"];

/** Runs code in plain Node with the flag the apps use, so Vitest cannot hide syntax or path problems. */
function runInNode(code: string, cwd: string, env: Record<string, string> = {}) {
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("ACP_")));
  const args = ["--experimental-strip-types", "--input-type=module", "-e", code];
  const options = { cwd, env: { ...inherited, ...env } as NodeJS.ProcessEnv, timeout: 45_000 };
  return new Promise<{ stdout: string; stderr: string }>((done) => {
    execFile(process.execPath, args, options, (_error, stdout, stderr) => done({ stdout, stderr }));
  });
}

const moduleUrl = (path: string) => JSON.stringify(pathToFileURL(join(ROOT, path)).href);

describe("adapters under Node type stripping (C2)", () => {
  it.concurrent.each(ADAPTER_IDS)("loads %s", async (adapterId) => {
    const result = await runInNode(
      `const { resolveWorkerAdapter } = await import(${moduleUrl("apps/worker/src/adapters/resolve-adapter.ts")});
       const { resolveIntegrationConfiguration } = await import(${moduleUrl("packages/config-loader/src/index.ts")});
       const { manifest } = await resolveWorkerAdapter(${JSON.stringify(adapterId)}, resolveIntegrationConfiguration({}));
       console.log("LOADED " + manifest.id);`,
      join(ROOT, "apps", "worker")
    );
    expect(result.stderr).not.toMatch(/ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX/);
    expect(result.stdout).toContain(`LOADED ${adapterId}`);
  });
});

describe("policy loading under the real runtime (C1)", () => {
  const load = async (profile: string, cwd: string, env?: Record<string, string>) =>
    (await runInNode(
      `const { resolvePolicyConfig } = await import(${moduleUrl("packages/config-loader/src/index.ts")});
       try { const p = resolvePolicyConfig(${JSON.stringify(profile)});
         console.log("POLICY " + JSON.stringify({ id: p.id, min: p.review.minEvidenceLevel, budget: p.budget?.enabled })); }
       catch (error) { console.log("REJECTED " + error.name + ": " + error.message); }`,
      cwd,
      env
    )).stdout;

  it.each([
    ["the worker folder", join(ROOT, "apps", "worker")],
    ["the control-plane folder", join(ROOT, "apps", "control-plane")],
    ["an unrelated folder", mkdtempSync(join(tmpdir(), "acp-cwd-"))]
  ])("applies strict-review-policy from %s", async (_label, cwd) => {
    expect(await load("strict-review-policy", cwd)).toContain(
      'POLICY {"id":"strict-review-policy","min":"strong","budget":true}'
    );
  });

  it("rejects a misspelled policy and names the valid ones", async () => {
    const output = await load("strict-reveiw-policy", join(ROOT, "apps", "worker"));
    expect(output).toContain('REJECTED PolicyConfigError: Policy "strict-reveiw-policy" was not found');
    expect(output).toContain("strict-review-policy");
  });

  it("rejects a file that is not a review policy", async () => {
    expect(await load("retry-policy", join(ROOT, "apps", "worker"))).toContain("REJECTED PolicyConfigError");
  });

  it("reports a wrong ACP_CONFIG_DIR instead of falling back", async () => {
    const output = await load("local-dev-policy", ROOT, { ACP_CONFIG_DIR: join(ROOT, "no-such-folder") });
    expect(output).toContain("REJECTED PolicyConfigError");
    expect(output).toContain("ACP_CONFIG_DIR");
  });
});
