export interface ArtifactBundleItem {
  id: string;
  path: string;
  kind: string;
}

export function bundleArtifacts(items: ArtifactBundleItem[]): ArtifactBundleItem[] {
  return [...items];
}
