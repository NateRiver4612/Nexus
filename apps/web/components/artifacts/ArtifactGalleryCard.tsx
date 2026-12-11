'use client';

import type { ArtifactListItemType } from '@nexus/types';
import { ArrowUpRight } from 'lucide-react';

import { ARTIFACT_TYPE_LABELS, displayArtifactType } from '@/components/ArtifactCard';
import {
  artifactFilePath,
  artifactSummary,
  artifactVersionLabel,
  formatArtifactBytes,
} from '@/lib/artifact';
import { cn } from '@/lib/utils';

import { ArtifactFolderMenu } from './ArtifactFolderMenu';
import { ArtifactGalleryThumbnail } from './ArtifactGalleryThumbnail';
import { ArtifactMilestoneTile } from './ArtifactMilestoneTile';

const STATUS_TONES: Record<ArtifactListItemType['status'], string> = {
  ready: 'bg-success-soft text-success-foreground',
  queued: 'bg-muted text-muted-foreground',
  generating: 'bg-accent-soft text-accent-foreground',
  failed: 'bg-destructive/10 text-destructive',
};

const statusLabel = (status: ArtifactListItemType['status']) =>
  status.charAt(0).toUpperCase() + status.slice(1);

type ArtifactGalleryCardProps = {
  artifact: ArtifactListItemType;
  onInspect: (artifact: ArtifactListItemType) => void;
  /** `M1…Mn` code for the artifact's milestone, from the gallery's derived ordering. */
  milestoneCode?: string;
};

export const ArtifactGalleryCard = ({
  artifact,
  onInspect,
  milestoneCode,
}: ArtifactGalleryCardProps) => {
  const displayType = displayArtifactType(artifact);
  const size = formatArtifactBytes(artifact.latestSize);
  const summary =
    artifactSummary(artifact) ??
    [ARTIFACT_TYPE_LABELS[displayType], size].filter(Boolean).join(' · ');

  return (
    <div className="group flex flex-col gap-3 rounded-item border border-border bg-surface p-3 text-left transition hover:border-foreground/20 hover:shadow-sm">
      <button
        type="button"
        onClick={() => onInspect(artifact)}
        aria-label={`Inspect ${artifact.name}`}
        className="w-full rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/70"
      >
        <ArtifactGalleryThumbnail artifact={artifact} />
      </button>

      <div className="flex flex-wrap items-center gap-1.5">
        <ArtifactFolderMenu artifact={artifact} />
        <span
          className={cn(
            'ml-auto shrink-0 rounded-pill px-2 py-0.5 text-[10px] font-bold',
            STATUS_TONES[artifact.status],
          )}
        >
          {statusLabel(artifact.status)} · {artifactVersionLabel(artifact)}
        </span>
      </div>

      <button
        type="button"
        onClick={() => onInspect(artifact)}
        aria-label={`Inspect ${artifact.name}`}
        className="min-w-0 space-y-1 rounded-control text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/70"
      >
        <h3 className="line-clamp-1 text-sm font-bold leading-snug text-foreground">
          {artifactFilePath(artifact)}
        </h3>
        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{summary}</p>
      </button>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-2.5">
        <ArtifactMilestoneTile artifact={artifact} milestoneCode={milestoneCode} />
        <button
          type="button"
          onClick={() => onInspect(artifact)}
          className="inline-flex shrink-0 items-center gap-1 rounded-control text-xs font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/70"
        >
          Inspect
          <ArrowUpRight className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </button>
      </div>
    </div>
  );
};
