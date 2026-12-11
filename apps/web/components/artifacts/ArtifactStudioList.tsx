'use client';

import type { ArtifactListItemType } from '@nexus/types';

import { ArtifactTypeIcon, displayArtifactType } from '@/components/ArtifactCard';
import { Skeleton } from '@/components/ui/skeleton';
import { artifactDisplayTitle, artifactVersionLabel, formatArtifactBytes } from '@/lib/artifact';
import { cn } from '@/lib/utils';

type ArtifactStudioListProps = {
  artifacts: ArtifactListItemType[];
  isLoading?: boolean;
  selectedId: string | null;
  onSelect: (artifact: ArtifactListItemType) => void;
};

/** Compact file list for the Studio Split view; the preview lives in the right pane. */
export const ArtifactStudioList = ({
  artifacts,
  isLoading = false,
  selectedId,
  onSelect,
}: ArtifactStudioListProps) => {
  return (
    <aside className="flex min-h-0 flex-col rounded-card border border-border bg-card">
      <header className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
        <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
          Files
        </h2>
        <span className="flex size-5 items-center justify-center rounded-full bg-muted text-[11px] font-bold text-muted-foreground">
          {artifacts.length}
        </span>
      </header>

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2.5">
        {isLoading ? (
          [0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-14 w-full rounded-item" />)
        ) : artifacts.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
            No files match these filters.
          </p>
        ) : (
          artifacts.map((artifact) => {
            const selected = artifact.id === selectedId;
            const size = formatArtifactBytes(artifact.latestSize);

            return (
              <button
                key={artifact.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(artifact)}
                className={cn(
                  'flex w-full items-start gap-2.5 rounded-item border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/70',
                  selected
                    ? 'border-action bg-action text-action-foreground'
                    : 'border-transparent hover:bg-muted',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-control border',
                    selected
                      ? 'border-action-foreground/20 bg-action-foreground/10 text-action-foreground'
                      : 'border-border/60 bg-surface-secondary text-muted-foreground',
                  )}
                >
                  <ArtifactTypeIcon type={displayArtifactType(artifact)} className="size-3.5" />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold">
                      {artifactDisplayTitle(artifact)}
                    </span>
                    {artifact.pendingRefinementId && (
                      <span
                        className={cn(
                          'shrink-0 rounded-pill px-1.5 py-0.5 text-[9px] font-bold',
                          selected
                            ? 'bg-action-foreground/15 text-action-foreground'
                            : 'bg-accent-secondary-soft text-accent-secondary-foreground',
                        )}
                      >
                        AI
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      'mt-0.5 flex items-center gap-1.5 text-[10px] font-medium',
                      selected ? 'text-action-foreground/70' : 'text-muted-foreground',
                    )}
                  >
                    <span className="truncate">{artifact.folderName ?? 'Unfiled'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="shrink-0">{artifactVersionLabel(artifact)}</span>
                    {size && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="shrink-0">{size}</span>
                      </>
                    )}
                  </span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
