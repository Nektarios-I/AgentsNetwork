import { existsSync } from "node:fs";
import { join } from "node:path";
import { resolveConfigDirectory, resolveFromProjectRoot } from "./config-directory.ts";
import { resolveRuntimeEnvironment, type ResolvedRuntimeEnvironment } from "./env.ts";

export interface ResolvedStartupConfiguration {
  runtime: ResolvedRuntimeEnvironment;
  appConfigPath: string;
  appConfigPresent: boolean;
}

export function resolveAppConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  const configuredPath = env.ACP_CONFIG_PATH?.trim();
  return configuredPath ? resolveFromProjectRoot(configuredPath) : join(resolveConfigDirectory(env), "app.config.yaml");
}

export function resolveStartupConfiguration(env: NodeJS.ProcessEnv = process.env): ResolvedStartupConfiguration {
  const runtime = resolveRuntimeEnvironment(env);
  const appConfigPath = resolveAppConfigPath(env);

  return {
    runtime,
    appConfigPath,
    appConfigPresent: existsSync(appConfigPath)
  };
}
