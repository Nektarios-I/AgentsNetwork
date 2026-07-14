import type { AdapterStatusResult } from "@acp/adapter-sdk";
import type { ResolvedIntegrationConfiguration } from "@acp/config-loader";

const IN_FLIGHT_ADAPTER_STATES = new Set<AdapterStatusResult["state"]>([
  "created",
  "queued",
  "submitted",
  "running",
  "waiting_for_external_event",
  "collecting_evidence"
]);

export function isAdapterStatusInFlight(state: AdapterStatusResult["state"]): boolean {
  return IN_FLIGHT_ADAPTER_STATES.has(state);
}

export function shouldDeferForAsyncAdapterCompletion(input: {
  adapterId: string;
  integration: ResolvedIntegrationConfiguration;
  status: AdapterStatusResult;
  isRerun: boolean;
}): boolean {
  if (input.isRerun) {
    return false;
  }

  if (!isAdapterStatusInFlight(input.status.state)) {
    return false;
  }

  if (input.adapterId === "cursor-agent" && input.integration.cursor.mode === "live") {
    return true;
  }

  if (input.adapterId === "copilot-pr" && input.integration.github.mode === "live") {
    return true;
  }

  return false;
}

export function isTerminalAdapterStatus(state: AdapterStatusResult["state"]): boolean {
  return state === "completed" || state === "failed" || state === "cancelled";
}
