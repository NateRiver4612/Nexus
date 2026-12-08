'use client';

import type { ArtifactContentType } from '@nexus/types';

import { useGetArtifactContent } from '@/hooks/useArtifacts';
import { useFilePreview, type FilePreviewState } from '@/hooks/useFilePreview';
import { isTextPreviewMime } from '@/lib/utils';

export type ArtifactContentState = {
  data: ArtifactContentType | undefined;
  isLoading: boolean;
  isError: boolean;
  isText: boolean;
  preview: FilePreviewState;
};

/**
 * One artifact version's text plus whatever its preview renderer needs. Shared by the chat
 * side panel and the artifacts Studio pane so both read content the same way.
 */
export function useArtifactContent({
  artifactId,
  version,
}: {
  artifactId: string;
  /** `undefined` follows the newest version. */
  version?: number;
}): ArtifactContentState {
  const { data, isLoading, isError } = useGetArtifactContent({
    variables: { id: artifactId, version },
  });

  const isText = data ? isTextPreviewMime(data.mimeType) : false;
  // Text comes from the content endpoint; binary versions are fetched as bytes here.
  const preview = useFilePreview({
    source: data ? { kind: 'artifact', artifactId, version: data.version } : null,
    mimeType: data?.mimeType ?? '',
    enabled: Boolean(data) && !isText,
  });

  return { data, isLoading, isError, isText, preview };
}
