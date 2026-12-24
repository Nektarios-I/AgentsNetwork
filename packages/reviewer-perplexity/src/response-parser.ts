import { ReviewDecisionSchema, ReviewerVerdictSchema, type ReviewDecision, type ReviewerVerdict } from "@acp/contracts";

export type ParsedReviewerResponse = { ok: true; verdict: ReviewerVerdict } | { ok: false; problem: string };

/** Every complete top-level {...} in the text; braces inside strings do not count. */
function findJsonObjects(text: string): unknown[] {
  const found: unknown[] = [];

  for (let start = text.indexOf("{"); start !== -1; start = text.indexOf("{", start)) {
    let depth = 0;
    let in_string = false;
    let end = -1;

    for (let index = start; index < text.length; index += 1) {
      const character = text[index];
      if (in_string) {
        if (character === "\\") {
          index += 1;
        } else if (character === '"') {
          in_string = false;
        }
      } else if (character === '"') {
        in_string = true;
      } else if (character === "{") {
        depth += 1;
      } else if (character === "}" && --depth === 0) {
        end = index;
        break;
      }
    }

    if (end === -1) {
      start += 1;
      continue;
    }

    try {
      found.push(JSON.parse(text.slice(start, end + 1)));
      start = end + 1;
    } catch {
      start += 1;
    }
  }

  return found;
}

/**
 * Accepts plain JSON, fenced JSON and JSON after reasoning text. A verdict is never
 * guessed from words, and an answer with two different verdicts is not an answer.
 */
export function parseReviewerResponse(raw: unknown): ParsedReviewerResponse {
  const text = typeof raw === "string" ? raw.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "") : "";
  const candidates = typeof raw === "string" ? findJsonObjects(text) : [raw];
  const results = candidates.map((candidate) => ReviewerVerdictSchema.safeParse(candidate));
  const valid = results.filter((result) => result.success).map((result) => result.data);
  const distinct = new Set(valid.map((verdict) => verdict.verdict));

  if (distinct.size > 1) {
    return { ok: false, problem: "The answer contains more than one verdict." };
  }

  const verdict = valid.at(-1);
  if (verdict) {
    return { ok: true, verdict };
  }

  const issues = results.find((result) => !result.success)?.error?.issues ?? [];
  return {
    ok: false,
    problem:
      issues.length > 0
        ? issues.map((issue) => `${issue.path.map(String).join(".") || "(root)"}: ${issue.message}`).join("; ")
        : "The answer contains no JSON object."
  };
}

export function toReviewDecision(verdict: ReviewerVerdict, evidence_refs: string[]): ReviewDecision {
  const describe = (finding: ReviewerVerdict["findings"][number]): string => {
    const place = finding.file ? `${finding.file}${finding.line ? `:${finding.line}` : ""}: ` : "";
    return `${place}${finding.summary}`;
  };
  const blocking = verdict.findings.filter(
    ({ classification }) => classification === "blocker" || classification === "required_change"
  );

  return ReviewDecisionSchema.parse({
    verdict: verdict.verdict,
    severity: verdict.severity,
    confidence: verdict.confidence,
    summary: verdict.summary,
    reasons: [],
    blockingIssues: blocking.map(describe),
    nonBlockingIssues: verdict.findings
      .filter(({ classification }) => classification === "optional_improvement")
      .map(describe),
    recommendedActions: blocking.flatMap(({ recommendation }) => (recommendation ? [recommendation] : [])),
    findings: verdict.findings.map((finding, index) => ({
      id: `finding-${index + 1}`,
      classification: finding.classification,
      summary: finding.summary,
      file: finding.file ?? undefined,
      line: finding.line ?? undefined,
      recommendation: finding.recommendation ?? undefined,
      evidence_refs: [],
      resolved: finding.classification === "accepted"
    })),
    needsRemediation: verdict.verdict === "request_changes",
    shouldEscalate: verdict.verdict === "escalate",
    evidenceReferences: evidence_refs,
    createdAt: new Date().toISOString()
  });
}
