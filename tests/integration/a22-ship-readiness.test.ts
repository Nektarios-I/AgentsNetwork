import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../..");

function readRepoFile(relativePath: string): string {
  const absolutePath = join(root, relativePath);
  expect(existsSync(absolutePath), `${relativePath} should exist`).toBe(true);
  return readFileSync(absolutePath, "utf8");
}

describe("A22 ship readiness", () => {
  it("packages version 0.3.0, the final release", () => {
    const pkg = JSON.parse(readRepoFile("package.json")) as { version: string };
    expect(pkg.version).toBe("0.3.0");
  });

  it("documents changelog and human ship/PR packet", () => {
    const changelog = readRepoFile("CHANGELOG.md");
    const checklist = readRepoFile("docs/planning/A22_SHIP_CHECKLIST.md");
    const prBody = readRepoFile("docs/planning/A22_PR_BODY.md");
    const handoff = readRepoFile("docs/planning/PROJECT_HANDOFF_A21.md");
    const planning = readRepoFile("docs/planning/A22_PLANNING.md");

    expect(changelog).toContain("## [0.2.0]");
    expect(changelog).toContain("## [0.3.0]");
    expect(checklist).toContain("v0.2.0");
    expect(checklist).toContain("git remote add origin");
    expect(prBody).toContain("A22");
    expect(handoff).toContain("a2-operational-foundation");
    expect(planning).toContain("Ship Readiness");
  });

  it("keeps release-images workflow tagged for v* publishes", () => {
    const workflow = readRepoFile(".github/workflows/release-images.yml").replace(/\r\n/g, "\n");
    const readme = readRepoFile("README.md");

    expect(workflow).toContain('tags:\n      - "v*"');
    expect(workflow).toContain("cosign sign");
    expect(workflow).toContain("syft");
    expect(readme).not.toContain("Next: A16+");
    expect(readme).toContain("A22");
    expect(readme).toContain("0.3.0");
  });
});
