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

const SCAFFOLD_ADAPTER_IDS = new Set(["aider", "gemini-cli", "continue"]);

const SCAFFOLD_CONFIG_KEYS: Record<
  string,
  Exclude<keyof ResolvedIntegrationConfiguration["scaffold"], "asyncEnabled">
> = {
  aider: "aider",
  "gemini-cli": "geminiCli",
  continue: "continue"
};

export function isAdapterStatusInFlight(state: AdapterStatusResult["state"]): boolean {
  return IN_FLIGHT_ADAPTER_STATES.has(state);
}

function isScaffoldLiveAsync(
  adapterId: string,
  integration: ResolvedIntegrationConfiguration
): boolean {
  if (!SCAFFOLD_ADAPTER_IDS.has(adapterId) || !integration.scaffold.asyncEnabled) {
    return false;
  }

  const configKey = SCAFFOLD_CONFIG_KEYS[adapterId];
  if (!configKey) {
    return false;
  }

  const scaffoldConfig = integration.scaffold[configKey];
  return scaffoldConfig.mode === "live";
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

  if (input.adapterId === "claude-code" && input.integration.scaffold.claudeCode.mode === "live") {
    return true;
  }

  if (input.adapterId === "copilot-pr" && input.integration.github.mode === "live") {
    return true;
  }

  if (isScaffoldLiveAsync(input.adapterId, input.integration)) {
    return true;
  }

  return false;
}

export function isTerminalAdapterStatus(state: AdapterStatusResult["state"]): boolean {
  return state === "completed" || state === "failed" || state === "cancelled";
}
