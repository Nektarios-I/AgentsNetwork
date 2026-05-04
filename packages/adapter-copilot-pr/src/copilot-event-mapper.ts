export interface InternalEventRecord {
  type: string;
  source: string;
  payload: Record<string, unknown>;
}

export function mapCopilotEvent(type: string, payload: Record<string, unknown>): InternalEventRecord {
  return {
    type,
    source: "copilot-pr",
    payload
  };
}
