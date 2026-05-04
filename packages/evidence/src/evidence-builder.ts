import type { EvidenceBundle, EvidenceLevel } from "@acp/contracts";

export interface EvidenceBuildInput {
  id: string;
  runId: string;
  taskId: string;
  adapterId: string;
  level: EvidenceLevel;
  collectedAt: string;
  diffs?: string[];
  logs?: string[];
  testResults?: string[];
  artifacts?: string[];
  references?: string[];
  metadata?: EvidenceBundle["metadata"];
  completeness?: EvidenceBundle["completeness"];
}

export function buildEvidenceBundle(input: EvidenceBuildInput): EvidenceBundle {
  return {
    id: input.id,
    runId: input.runId,
    taskId: input.taskId,
    adapterId: input.adapterId,
    level: input.level,
    metadata: input.metadata ?? {},
    diffs: input.diffs ?? [],
    logs: input.logs ?? [],
    testResults: input.testResults ?? [],
    artifacts: input.artifacts ?? [],
    references: input.references ?? [],
    collectedAt: input.collectedAt,
    completeness: input.completeness ?? { required: [], present: [], missing: [] }
  };
}
