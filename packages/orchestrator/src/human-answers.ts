import { createHash } from "node:crypto";
import type { HumanAnswer, HumanAnswerEffect, HumanRequest } from "@acp/contracts";

/** The same reason and question give the same fingerprint, whatever the timings in them. */
export function compute_question_fingerprint(...parts: Array<string | undefined>): string {
  const material = parts
    .filter(Boolean)
    .join("|")
    .toLowerCase()
    .replace(/\d+(?:\.\d+)?\s*(?:ms|s|seconds?)\b/g, "<time>");
  return createHash("sha256").update(material).digest("hex").slice(0, 16);
}

/** Undefined when the request has no such option. */
export function resolve_answer_effect(
  request: HumanRequest,
  selected_option_id?: string
): HumanAnswerEffect | undefined {
  if (!selected_option_id) {
    return request.topic === "budget" || request.topic === "duplicate"
      ? (request.options.find(({ id }) => id === "continue")?.effect ?? "continue")
      : "revise";
  }

  const option = request.options.find(({ id }) => id === selected_option_id);
  if (!option) {
    return undefined;
  }
  // Requests saved by older versions have options without an effect.
  return option.effect ?? (option.id === "cancel" ? "cancel" : "revise");
}

/** For prompts of the worker and the reviewer. */
export function format_human_answers(answers: HumanAnswer[] = []): string | undefined {
  return answers.length > 0
    ? answers.map(({ question, answer }) => `- Question: ${question}\n  Answer: ${answer}`).join("\n")
    : undefined;
}
