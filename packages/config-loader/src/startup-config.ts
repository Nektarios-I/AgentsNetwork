import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { resolveRuntimeEnvironment, type ResolvedRuntimeEnvironment } from "./env.ts";

export interface ResolvedStartupConfiguration {
  runtime: ResolvedRuntimeEnvironment;
  appConfigPath: string;
  appConfigPresent: boolean;
}

export function resolveAppConfigPath(env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): string {
  const configuredPath = env.ACP_CONFIG_PATH ?? "config/app.config.yaml";
  return resolve(cwd, configuredPath);
}

export function resolveStartupConfiguration(
  env: NodeJS.ProcessEnv = process.env,
  cwd = process.cwd()
): ResolvedStartupConfiguration {
  const runtime = resolveRuntimeEnvironment(env);
  const appConfigPath = resolveAppConfigPath(env, cwd);

  return {
    runtime,
    appConfigPath,
    appConfigPresent: existsSync(appConfigPath)
  };
}
