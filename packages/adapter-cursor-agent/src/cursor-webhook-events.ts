export interface NormalizedCursorWebhookEvent {
  runId: string;
  adapterRunId?: string;
  cursorAgentId?: string;
  cursorRunId?: string;
  status: string;
  pullRequestUrl?: string;
  payload: Record<string, unknown>;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

export function normalizeCursorWebhookEvent(payload: Record<string, unknown>): NormalizedCursorWebhookEvent | undefined {
  const runId = readString(payload.runId);
  if (!runId) {
    return undefined;
  }

  const status = readString(payload.status) ?? "finished";

  return {
    runId,
    adapterRunId: readString(payload.adapterRunId),
    cursorAgentId: readString(payload.cursorAgentId),
    cursorRunId: readString(payload.cursorRunId),
    status,
    pullRequestUrl: readString(payload.pullRequestUrl),
    payload
  };
}

export function mapCursorWebhookStatusToAdapterState(status: string): "completed" | "failed" | "running" {
  if (status === "finished" || status === "completed") {
    return "completed";
  }

  if (status === "error" || status === "failed" || status === "cancelled") {
    return "failed";
  }

  return "running";
}

function readHeaderValue(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : undefined;
}

export function resolveCursorDeliveryId(
  headers: Record<string, string | string[] | undefined>,
  event: NormalizedCursorWebhookEvent
): string {
  const headerDelivery =
    readHeaderValue(headers["x-cursor-delivery"]) ??
    readHeaderValue(headers["x-acp-delivery"]) ??
    readHeaderValue(headers["x-request-id"]);

  if (headerDelivery) {
    return headerDelivery;
  }

  const identity = event.cursorRunId ?? event.adapterRunId ?? event.status;
  return `cursor:${event.runId}:${identity}`;
}
