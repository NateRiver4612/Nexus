'use client';

import type { ArtifactListItemType } from '@nexus/types';

import { cn } from '@/lib/utils';

import { ArtifactStudioList } from './ArtifactStudioList';
import { ArtifactStudioPane } from './ArtifactStudioPane';

type ArtifactStudioSplitProps = {
  artifacts: ArtifactListItemType[];
  isLoading?: boolean;
  selectedArtifactId: string | null;
  onSelectArtifact: (artifact: ArtifactListItemType) => void;
  className?: string;
};

/** Studio Split: compact file list on the left, full preview/inspector on the right. */
export const ArtifactStudioSplit = ({
  artifacts,
  isLoading = false,
  selectedArtifactId,
  onSelectArtifact,
  className,
}: ArtifactStudioSplitProps) => {
  const selected = artifacts.find((artifact) => artifact.id === selectedArtifactId) ?? null;

  return (
    <div
      className={cn(
        'grid min-h-[32rem] gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[19rem_minmax(0,1fr)]',
        className,
      )}
    >
      <ArtifactStudioList
        artifacts={artifacts}
        isLoading={isLoading}
        selectedId={selected?.id ?? null}
        onSelect={onSelectArtifact}
      />

      {selected ? (
        <ArtifactStudioPane key={selected.id} artifact={selected} />
      ) : (
        <div className="flex min-h-[24rem] items-center justify-center rounded-card border border-dashed border-border bg-surface-secondary px-6 text-center text-sm text-muted-foreground">
          Select a file to preview it here.
        </div>
      )}
    </div>
  );
};
