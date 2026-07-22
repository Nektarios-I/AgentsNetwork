import type { CliResult } from "../cli-runner.ts";

export interface ApiErrorBody {
  ok: false;
  error: string;
  command?: string;
  cliResult?: CliResult;
}

export function cliFailure(
  error: string,
  cliResult: CliResult,
  statusCode = 502
): { statusCode: number; body: ApiErrorBody } {
  return {
    statusCode,
    body: {
      ok: false,
      error,
      command: cliResult.command,
      cliResult
    }
  };
}

export function parseLogsOutput(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .filter((line) => line.length > 0 && !line.startsWith("[logs]") && !line.startsWith("--- "));
}
