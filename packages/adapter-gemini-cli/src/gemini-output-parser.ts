export interface GeminiParsedOutput {
  summary: string;
  changes: string[];
}

export function parseGeminiOutput(rawOutput: string): GeminiParsedOutput {
  const lines = rawOutput.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return {
    summary: lines[0] ?? "Gemini output unavailable.",
    changes: lines.slice(1)
  };
}
