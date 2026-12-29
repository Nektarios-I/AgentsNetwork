import type { EvidenceBundle, ReviewDecision, Run, Task, UsageAggregate } from "@acp/contracts";

const MAX_TEXT = 2_000;

/** Text of a model or a worker must not notify people or close issues on GitHub. */
function quiet(text: string): string {
  return text
    .slice(0, MAX_TEXT)
    .replace(/@(?=[A-Za-z0-9])/g, "@\u200b")
    .replace(/#(?=\d)/g, "#\u200b")
    .replace(/</g, "&lt;");
}

function inline_code(text: string): string {
  return `\`${text.replace(/`/g, "'").replace(/\s+/g, " ")}\``;
}

export function build_pull_request_text(input: {
  task: Task;
  run: Run;
  branch: string;
  evidence?: EvidenceBundle;
  review?: ReviewDecision;
  usage: UsageAggregate;
  withheld_files: string[];
}): { title: string; body: string } {
  const { task, run, evidence, review, usage, withheld_files } = input;
  const notes = (review?.findings ?? []).filter(({ classification }) => classification === "optional_improvement");
  const cost = usage.cost_usd === undefined ? "unknown" : `$${usage.cost_usd.toFixed(2)}${usage.has_estimated ? ", partly estimated" : ""}`;

  const body = [
    "Made by a coding agent and checked by Agent Control Plane. **A person must review and merge it.**",
    "",
    "## Task",
    "",
    quiet(task.objective),
    "",
    "## Checks run by ACP",
    "",
    ...(evidence?.checks?.length
      ? evidence.checks.map(
          ({ command, status, duration_ms }) =>
            `- ${inline_code(command)}: **${status.replace("_", " ")}** (${(duration_ms / 1_000).toFixed(1)} s)`
        )
      : ["- none"]),
    "",
    "## Review",
    "",
    review ? `**${review.verdict.replaceAll("_", " ")}** (confidence: ${review.confidence}): ${quiet(review.summary)}` : "none",
    ...notes.map(({ summary, file, line }) => `- ${file ? `${inline_code(line ? `${file}:${line}` : file)}: ` : ""}${quiet(summary)}`),
    "",
    "## Run",
    "",
    `- Run: ${inline_code(run.id)} on ${inline_code(input.branch)}`,
    `- Changed files: ${evidence?.changed_files?.length ?? 0}`,
    `- Fix cycles: ${run.currentAttempt}`,
    `- Cost: ${cost}`,
    ...(withheld_files.length > 0
      ? [`- Not included, because they may hold secrets: ${withheld_files.map(inline_code).join(", ")}`]
      : [])
  ].join("\n");

  const first_line = task.objective.trim().split("\n")[0]!;
  return { title: quiet(first_line.length > 100 ? `${first_line.slice(0, 97)}...` : first_line), body };
}
