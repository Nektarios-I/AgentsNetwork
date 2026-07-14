export interface LoadedEnvironment {
  values: Record<string, string | undefined>;
  missing: string[];
}

export function readEnvironment(requiredKeys: string[]): LoadedEnvironment {
  const values: Record<string, string | undefined> = {};
  const missing: string[] = [];

  for (const key of requiredKeys) {
    const value = process.env[key];
    values[key] = value;
    if (value === undefined || value.length === 0) {
      missing.push(key);
    }
  }

  return { values, missing };
}

export interface ResolvedRuntimeEnvironment {
  redisUrl: string;
  httpHost: string;
  httpPort: number;
}

function parsePort(value: string, label: string): number {
  const port = Number.parseInt(value, 10);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`[config-loader] Invalid ${label} "${value}". Expected a TCP port between 1 and 65535.`);
  }

  return port;
}

export function resolveRuntimeEnvironment(env: NodeJS.ProcessEnv = process.env): ResolvedRuntimeEnvironment {
  const redisUrl = env.ACP_REDIS_URL ?? env.REDIS_URL ?? "redis://127.0.0.1:6379";
  const httpHost = env.ACP_HTTP_HOST ?? env.HOST ?? "127.0.0.1";
  const httpPort = parsePort(env.ACP_HTTP_PORT ?? env.PORT ?? "3000", "HTTP port");

  return {
    redisUrl,
    httpHost,
    httpPort
  };
}
