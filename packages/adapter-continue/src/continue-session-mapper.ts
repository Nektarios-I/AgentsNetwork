export interface ContinueSessionRecord {
  sessionId: string;
  state: string;
  notes: string[];
}

export function mapContinueSession(sessionId: string, state: string, notes: string[] = []): ContinueSessionRecord {
  return {
    sessionId,
    state,
    notes
  };
}
