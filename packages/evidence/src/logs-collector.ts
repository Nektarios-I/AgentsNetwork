export interface LogSummary {
  entries: string[];
}

export function collectLogSummary(entries: string[]): LogSummary {
  return { entries };
}
