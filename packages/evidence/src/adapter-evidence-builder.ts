import type { CheckResult, EvidenceBundle, EvidenceCollection, EvidenceLevel, WorkerState } from "@acp/contracts";
import { buildEvidenceBundle } from "./evidence-builder.ts";
import { deriveAdapterEvidenceLevel } from "./evidence-level.ts";

/** What the worker changed and what the local checks said about it. */
export interface CollectedChange {
  collection: EvidenceCollection;
  diff?: string;
  changed_files?: string[];
  diff_truncated?: boolean;
  checks?: CheckResult[];
}

export interface AdapterEvidenceBuildInput {
  id: string;
  runId: string;
  taskId: string;
  adapterId: string;
  repository: NonNullable<EvidenceBundle["metadata"]>["repository"];
  collectedAt: string;
  // Use flexible shapes for adapter results to avoid coupling test-level
  // code to the adapter-sdk package build order.
  submissionResult: { adapterRunId: string; externalIds?: Record<string, string | undefined> };
  statusResult: { state: string; summary?: string };
  adapterReferences: string[];
  workerState?: WorkerState;
  change?: CollectedChange;
}

/**
 * Strong evidence is a complete diff with passing checks. Made-up evidence never
 * counts as strong, and without a diff there is nothing solid to review.
 */
function deriveEvidenceLevel(input: AdapterEvidenceBuildInput, referenceCount: number): EvidenceLevel {
  const from_references = deriveAdapterEvidenceLevel(input.statusResult, referenceCount);
  const change = input.change;
  if (!change || from_references === "minimal") {
    return from_references;
  }

  if (!change.diff) {
    return "partial";
  }

  const checks = change.checks ?? [];
  const all_passed = checks.length > 0 && checks.every((check) => check.status === "passed");
  return change.collection === "workspace" && all_passed && !change.diff_truncated ? "strong" : "sufficient";
}

export function buildAdapterEvidenceBundle(input: AdapterEvidenceBuildInput): EvidenceBundle {
  const adapterReference = `adapter:${input.submissionResult.adapterRunId}`;
  const externalReferences = Object.entries(input.submissionResult.externalIds ?? {}).map(
    ([key, value]) => `${key}:${value}`
  );
  const references = Array.from(
    new Set([adapterReference, ...input.adapterReferences, ...externalReferences].filter((reference) => reference.length > 0))
  );

  const statusLog = input.statusResult.summary ? `${input.adapterId} status: ${input.statusResult.summary}` : undefined;
  const logs = statusLog ? [statusLog] : [];
  const evidenceLevel = deriveEvidenceLevel(input, references.length);

  const { diff, checks, changed_files } = input.change ?? {};
  const collected = {
    diffs: diff ? [diff] : [],
    testResults: (checks ?? []).map((check) => `${check.command}: ${check.status}`),
    artifacts: changed_files ?? []
  };
  const optional = ["diffs", "testResults", "artifacts"] as const;

  const bundle = buildEvidenceBundle({
    id: input.id,
    runId: input.runId,
    taskId: input.taskId,
    adapterId: input.adapterId,
    level: evidenceLevel,
    collectedAt: input.collectedAt,
    metadata: {
      repository: input.repository
    },
    ...collected,
    logs,
    references,
    completeness: {
      required: ["adapterRunId", "adapterState", "adapterReferences", "statusSummary"],
      present: [
        "adapterRunId",
        "adapterState",
        ...(input.statusResult.summary ? ["statusSummary"] : []),
        ...(references.length > 0 ? ["adapterReferences"] : []),
        ...optional.filter((name) => collected[name].length > 0)
      ],
      missing: optional.filter((name) => collected[name].length === 0)
    }
  });

  return {
    ...bundle,
    worker_state: input.workerState,
    collection: input.change?.collection,
    checks,
    changed_files,
    review_truncated: input.change?.diff_truncated
  };
}
