'use client';

import type { ReactNode } from 'react';
import type { ArtifactContentType } from '@nexus/types';

import { FilePreview } from '@/components/FilePreview';
import { Skeleton } from '@/components/ui/skeleton';
import type { FilePreviewState } from '@/hooks/useFilePreview';

type ArtifactPreviewBodyProps = {
  name: string;
  data: ArtifactContentType | undefined;
  isText: boolean;
  preview: FilePreviewState;
  isLoading: boolean;
  isError: boolean;
  /** Renders this text instead of the saved content — used to preview unsaved edits. */
  contentOverride?: string;
  /** Shown when there is no content to render (e.g. the artifact's type icon). */
  empty?: ReactNode;
};

/** Shared body for every artifact viewer: loading/error, the mime renderer, and sources. */
export const ArtifactPreviewBody = ({
  name,
  data,
  isText,
  preview,
  isLoading,
  isError,
  contentOverride,
  empty,
}: ArtifactPreviewBodyProps) => {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      {isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      )}

      {isError && (
        <p className="text-sm text-error">This artifact could not be loaded. Try again.</p>
      )}

      {data && (
        <FilePreview
          name={name}
          mimeType={preview.mimeType || data.mimeType}
          text={isText ? (contentOverride ?? data.content) : null}
          objectUrl={preview.objectUrl}
          buffer={preview.buffer}
          isLoading={preview.isLoading}
          error={preview.error}
        />
      )}

      {data && data.sources.length > 0 && (
        <div className="mt-6 border-t border-border pt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Sources
          </p>
          <ul className="space-y-1">
            {data.sources.map((source) => (
              <li key={source.url}>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm text-primary-foreground hover:underline"
                >
                  {source.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!isLoading && !isError && !data && empty}
    </div>
  );
};
