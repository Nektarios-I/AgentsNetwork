import { describe, expect, it } from "vitest";

function parseRedisEndpoint(redisUrl = "redis://127.0.0.1:6379") {
  const parsed = new URL(redisUrl);
  const port = Number.parseInt(parsed.port || "6379", 10);
  return {
    url: redisUrl,
    host: parsed.hostname || "127.0.0.1",
    port: Number.isInteger(port) ? port : 6379
  };
}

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
