import { isThumbnailableMime } from '@nexus/shared-helpers';
import type { ArtifactListType, ArtifactRefType } from '@nexus/types';
import { artifactTypeSchema } from '@nexus/zod-schemas';

import { isTextPreviewMime } from './utils';

/** Slim API rows to the panel/message shape, dropping any artifact whose type we don't render. */
export function toArtifactRefs(artifacts: ArtifactListType): ArtifactRefType[] {
  return artifacts.flatMap((artifact) => {
    const type = artifactTypeSchema.safeParse(artifact.type);
    if (!type.success) return [];
    return [
      {
        id: artifact.id,
        name: artifact.name,
        type: type.data,
        version: artifact.latestVersion ?? 1,
      },
    ];
  });
}

/** The panel ref for one artifact id, or undefined when it isn't in the list. */
export function findArtifactRef(
  artifacts: ArtifactListType,
  id: string,
): ArtifactRefType | undefined {
  const artifact = artifacts.find((item) => item.id === id);
  return artifact ? toArtifactRefs([artifact])[0] : undefined;
}

type ArtifactKind = ArtifactRefType['type'];

/** Gallery filter pills, mapped from the stored artifact types (no extra DB categories). */
export type ArtifactCategory = 'all' | 'documents' | 'code' | 'data' | 'media';

export const ARTIFACT_CATEGORIES: readonly {
  value: ArtifactCategory;
  label: string;
  types: readonly ArtifactKind[] | null;
}[] = [
  { value: 'all', label: 'All Artifacts', types: null },
  {
    value: 'documents',
    label: 'Documents & Reports',
    types: ['report', 'proposal', 'document', 'study_guide'],
  },
  { value: 'code', label: 'Code & Diagrams', types: ['code', 'diagram'] },
  { value: 'data', label: 'Data & Docs', types: ['spreadsheet', 'presentation', 'pdf', 'file'] },
  { value: 'media', label: 'Media & Audio', types: ['image', 'audio', 'video'] },
] as const;

export function artifactMatchesCategory(
  artifact: Pick<ArtifactListType[number], 'type'>,
  category: ArtifactCategory,
) {
  if (category === 'all') return true;
  const definition = ARTIFACT_CATEGORIES.find((item) => item.value === category);
  return definition?.types?.includes(artifact.type) ?? false;
}

/** `docs/BRIEF.md` when filed, otherwise the bare filename. */
export function artifactFilePath(artifact: Pick<ArtifactListType[number], 'name' | 'folderSlug'>) {
  return artifact.folderSlug ? `${artifact.folderSlug}/${artifact.name}` : artifact.name;
}

/** The deliverable's name when there is one, else the filename without its extension. */
export function artifactDisplayTitle(
  artifact: Pick<ArtifactListType[number], 'name' | 'deliverableName'>,
) {
  const deliverableName = artifact.deliverableName?.trim();
  if (deliverableName) return deliverableName;
  return artifact.name.replace(/\.[a-z0-9]{1,5}$/i, '') || artifact.name;
}

/** Two-line card copy: the deliverable's description when it exists. */
export function artifactSummary(
  artifact: Pick<ArtifactListType[number], 'deliverableDescription'>,
) {
  return artifact.deliverableDescription?.trim() || null;
}

export function formatArtifactBytes(bytes: number | null | undefined) {
  if (bytes === null || bytes === undefined) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function artifactVersionLabel(artifact: Pick<ArtifactListType[number], 'latestVersion'>) {
  return `v${artifact.latestVersion ?? 1}`;
}

const TYPE_BADGES: Record<ArtifactKind, string> = {
  report: 'RPT',
  proposal: 'PROP',
  document: 'DOC',
  study_guide: 'GUIDE',
  diagram: 'DIAG',
  code: 'CODE',
  spreadsheet: 'XLSX',
  presentation: 'PPTX',
  pdf: 'PDF',
  image: 'IMG',
  audio: 'AUDIO',
  video: 'VID',
  file: 'FILE',
};

/** Cover badge: the real extension when the name has one, otherwise a short type label. */
export function artifactTypeBadge(artifact: Pick<ArtifactListType[number], 'name' | 'type'>) {
  if (/\.[a-z0-9]{1,5}$/i.test(artifact.name)) {
    return artifact.name.split('.').pop()!.toUpperCase().slice(0, 4);
  }
  return TYPE_BADGES[artifact.type] ?? artifact.type.toUpperCase().slice(0, 4);
}

/** Text versions (markdown, code, JSON, Mermaid) can be read, edited, and AI-refined. */
export function isEditableArtifact(artifact: Pick<ArtifactListType[number], 'latestMimeType'>) {
  return Boolean(artifact.latestMimeType && isTextPreviewMime(artifact.latestMimeType));
}

/** Only some MIME types get a generated cover; the rest use the type badge/icon. */
export function canPreviewArtifactThumbnail(
  artifact: Pick<ArtifactListType[number], 'latestMimeType'>,
) {
  return isThumbnailableMime(artifact.latestMimeType);
}
