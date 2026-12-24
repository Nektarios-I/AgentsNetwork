import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildUserRedisCommand, parseRedisEndpoint } from "../../scripts/redis-local.mjs";

describe("redis endpoint parsing", () => {
  it("parses host and port", () => {
    expect(parseRedisEndpoint("redis://127.0.0.1:6379")).toEqual({
      url: "redis://127.0.0.1:6379",
      host: "127.0.0.1",
      port: 6379
    });
  });

  it("defaults port when omitted", () => {
    expect(parseRedisEndpoint("redis://10.0.0.5")).toEqual({
      url: "redis://10.0.0.5",
      host: "10.0.0.5",
      port: 6379
    });
  });
});

describe("redis network exposure (H13)", () => {
  it("starts the user Redis on loopback with protected mode on", () => {
    const command = buildUserRedisCommand();
    expect(command).toContain("--bind 127.0.0.1");
    expect(command).toContain("--protected-mode yes");
  });

  it("never opens Redis to all interfaces or turns protected mode off", () => {
    const source = readFileSync(join(process.cwd(), "scripts", "redis-local.mjs"), "utf8");
    expect(source).not.toMatch(/0\.0\.0\.0/);
    expect(source).not.toMatch(/protected-mode no/);
  });

  it("publishes the Docker Compose Redis port on loopback only", () => {
    const compose = readFileSync(join(process.cwd(), "docker-compose.yml"), "utf8");
    expect(compose).toContain('"127.0.0.1:6379:6379"');
    expect(compose).not.toMatch(/-\s*"6379:6379"/);
  });
});
