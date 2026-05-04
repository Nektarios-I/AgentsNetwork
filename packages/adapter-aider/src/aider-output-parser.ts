export interface AiderParsedOutput {
  summary: string;
  changedFiles: string[];
}

export function parseAiderOutput(rawOutput: string): AiderParsedOutput {
  const lines = rawOutput.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return {
    summary: lines[0] ?? "Aider output unavailable.",
    changedFiles: lines.filter((line) => line.startsWith("FILE:")).map((line) => line.replace(/^FILE:\s*/, ""))
  };
}
