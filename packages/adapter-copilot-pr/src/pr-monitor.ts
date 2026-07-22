import type { AdapterStatusResult } from "@acp/adapter-sdk";

export interface CopilotPrStatus {
  prNumber?: number;
  state: AdapterStatusResult["state"];
  latestCommitSha?: string;
}

export function mapPrStatus(state: string, prNumber?: number, latestCommitSha?: string): CopilotPrStatus {
  const normalized = state.trim().toLowerCase();
  const mappedState: AdapterStatusResult["state"] =
    normalized === "closed" || normalized === "merged" ? "completed" : "running";

  return { state: mappedState, prNumber, latestCommitSha };
}
