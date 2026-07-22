import type { EvidenceLevel } from "@acp/contracts";

const EVIDENCE_LEVEL_RANK: Record<EvidenceLevel, number> = {
  minimal: 0,
  partial: 1,
  sufficient: 2,
  strong: 3
};

export function meetsMinEvidenceLevel(level: EvidenceLevel, minimum: EvidenceLevel): boolean {
  return EVIDENCE_LEVEL_RANK[level] >= EVIDENCE_LEVEL_RANK[minimum];
}
