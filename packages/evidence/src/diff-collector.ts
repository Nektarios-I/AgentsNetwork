export interface DiffSummary {
  changedFiles: string[];
  diffText: string;
}

export function collectDiffSummary(changedFiles: string[], diffText: string): DiffSummary {
  return { changedFiles, diffText };
}
