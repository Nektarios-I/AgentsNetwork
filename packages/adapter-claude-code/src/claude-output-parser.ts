export interface ClaudeParsedOutput {
  summary: string;
  notes: string[];
}

export function parseClaudeOutput(rawOutput: string): ClaudeParsedOutput {
  const lines = rawOutput.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return {
    summary: lines[0] ?? "Claude output unavailable.",
    notes: lines.slice(1)
  };
}
