import { afterEach, describe, expect, it, vi } from "vitest";
import { buildRuntimeEnv } from "../../scripts/dev-session.mjs";
import { resolveE2eRedisUrl } from "../../scripts/e2e-stack.mjs";

describe("test stack isolation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("lets the shell environment win over .env and the Redis override file", () => {
    vi.stubEnv("ACP_REDIS_URL", "redis://127.0.0.1:65001");
    expect(buildRuntimeEnv().ACP_REDIS_URL).toBe("redis://127.0.0.1:65001");
  });

  it("refuses to fall back to the developer's Redis for E2E", () => {
    expect(() => resolveE2eRedisUrl({ ACP_REDIS_URL: "redis://127.0.0.1:6379" })).toThrow(/ACP_E2E_REDIS_URL/);
    expect(resolveE2eRedisUrl({ ACP_E2E_REDIS_URL: "redis://127.0.0.1:65002" })).toBe("redis://127.0.0.1:65002");
  });
});
