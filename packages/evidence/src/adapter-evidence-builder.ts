import type { EvidenceBundle, EvidenceLevel } from "@acp/contracts";
import { buildEvidenceBundle } from "./evidence-builder.ts";
import { deriveAdapterEvidenceLevel } from "./evidence-level.ts";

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
}

function deriveEvidenceLevel(statusResult: { summary?: string }, referenceCount: number): EvidenceLevel {
  return deriveAdapterEvidenceLevel(statusResult, referenceCount);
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
  const evidenceLevel = deriveEvidenceLevel(input.statusResult, references.length);

  return buildEvidenceBundle({
    id: input.id,
    runId: input.runId,
    taskId: input.taskId,
    adapterId: input.adapterId,
    level: evidenceLevel,
    collectedAt: input.collectedAt,
    metadata: {
      repository: input.repository
    },
    logs,
    references,
    completeness: {
      required: ["adapterRunId", "adapterState", "adapterReferences", "statusSummary"],
      present: [
        "adapterRunId",
        "adapterState",
        ...(input.statusResult.summary ? ["statusSummary"] : []),
        ...(references.length > 0 ? ["adapterReferences"] : [])
      ],
      missing: ["diffs", "testResults", "artifacts"]
    }
  });
}