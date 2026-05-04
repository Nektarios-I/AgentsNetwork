export interface ArtifactRecord {
  id: string;
  runId: string;
  path: string;
  createdAt: string;
}

export class ArtifactRepository {
  private readonly artifacts = new Map<string, ArtifactRecord>();

  save(artifact: ArtifactRecord): ArtifactRecord {
    this.artifacts.set(artifact.id, artifact);
    return artifact;
  }

  listByRunId(runId: string): ArtifactRecord[] {
    return [...this.artifacts.values()].filter((artifact) => artifact.runId === runId);
  }
}
