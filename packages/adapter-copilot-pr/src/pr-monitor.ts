export interface CopilotPrStatus {
  prNumber?: number;
  state: string;
  latestCommitSha?: string;
}

export function mapPrStatus(state: string, prNumber?: number, latestCommitSha?: string): CopilotPrStatus {
  return { state, prNumber, latestCommitSha };
}
