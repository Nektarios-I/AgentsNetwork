import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../..");

function readRepoFile(relativePath: string): string {
  const absolutePath = join(root, relativePath);
  expect(existsSync(absolutePath), `${relativePath} should exist`).toBe(true);
  return readFileSync(absolutePath, "utf8");
}

describe("A10 container and deploy artifacts", () => {
  it("defines multi-target Dockerfile for control-plane and worker", () => {
    const dockerfile = readRepoFile("Dockerfile");

    expect(dockerfile).toContain("FROM deps AS control-plane");
    expect(dockerfile).toContain("FROM deps AS worker");
    expect(dockerfile).toContain("pnpm install --frozen-lockfile");
    expect(dockerfile).toContain(".npmrc");
    expect(dockerfile).toContain("apps/control-plane/src/main.ts");
    expect(dockerfile).toContain("apps/worker/src/main.ts");
  });

  it("ships docker compose full profile for containerized stack", () => {
    const compose = readRepoFile("docker-compose.yml");

    expect(compose).toContain('profiles: ["full"]');
    expect(compose).toContain("target: control-plane");
    expect(compose).toContain("target: worker");
    expect(compose).toContain("acp/control-plane:latest");
    expect(compose).toContain("acp/worker:latest");
  });

  it("includes helm chart templates mirroring kubernetes manifests", () => {
    const chart = readRepoFile("deploy/helm/acp/Chart.yaml");
    const values = readRepoFile("deploy/helm/acp/values.yaml");

    expect(chart).toContain("name: acp");
    expect(values).toContain("controlPlane: acp/control-plane:latest");
    expect(values).toContain("worker: acp/worker:latest");
    expect(existsSync(join(root, "deploy/helm/acp/templates/control-plane.yaml"))).toBe(true);
    expect(existsSync(join(root, "deploy/helm/acp/templates/worker.yaml"))).toBe(true);
    expect(existsSync(join(root, "deploy/helm/acp/templates/servicemonitor.yaml"))).toBe(true);
  });

  it("includes kustomization and prometheus ServiceMonitor resources", () => {
    const kustomization = readRepoFile("deploy/kubernetes/kustomization.yaml");
    const serviceMonitor = readRepoFile("deploy/kubernetes/servicemonitor.yaml");

    expect(kustomization).toContain("servicemonitor.yaml");
    expect(serviceMonitor).toContain("kind: ServiceMonitor");
    expect(serviceMonitor).toContain('path: /metrics');
  });

  it("documents image build entrypoint", () => {
    const script = readRepoFile("scripts/build-images.mjs");

    expect(script).toContain("acp/control-plane:latest");
    expect(script).toContain("acp/worker:latest");
  });
});
