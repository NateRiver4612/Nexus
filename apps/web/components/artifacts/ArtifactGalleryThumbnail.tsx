'use client';

import type { ArtifactListItemType } from '@nexus/types';
import { Play } from 'lucide-react';

import { ArtifactTypeIcon, displayArtifactType } from '@/components/ArtifactCard';
import { MediaThumbnail } from '@/components/MediaThumbnail';
import { useThumbnailUrl } from '@/hooks/useThumbnailUrl';
import { artifactFilePath, artifactTypeBadge, canPreviewArtifactThumbnail } from '@/lib/artifact';
import { cn } from '@/lib/utils';

const TONES: Record<string, string> = {
  report: 'bg-accent-soft text-accent-foreground',
  proposal: 'bg-accent-secondary-soft text-accent-secondary-foreground',
  document: 'bg-accent-soft text-accent-foreground',
  study_guide: 'bg-primary-soft text-primary-foreground',
  diagram: 'bg-accent-secondary-soft text-accent-secondary-foreground',
  code: 'bg-accent-tertiary-soft text-accent-tertiary-foreground',
  spreadsheet: 'bg-success-soft text-success-foreground',
  presentation: 'bg-accent-tertiary-soft text-accent-tertiary-foreground',
  pdf: 'bg-muted text-muted-foreground',
  image: 'bg-accent-secondary-soft text-accent-secondary-foreground',
  audio: 'bg-accent-tertiary-soft text-accent-tertiary-foreground',
  video: 'bg-accent-secondary-soft text-accent-secondary-foreground',
  file: 'bg-muted text-muted-foreground',
};

/** Decorative bar heights (%) so the static audio cover echoes the waveform player. */
const AUDIO_WAVEFORM_HEIGHTS = [42, 68, 30, 88, 54, 76, 36, 96, 58, 32, 72, 48, 84, 40, 62, 28];

type AudioArtifactCoverProps = { badge: string; path: string };

const AudioArtifactCover = ({ badge, path }: AudioArtifactCoverProps) => (
  <div className="flex size-full flex-col justify-between bg-surface-secondary p-3">
    <div className="flex items-start justify-between gap-2">
      <span className="rounded-pill bg-surface/80 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-foreground">
        {badge}
      </span>
      <ArtifactTypeIcon type="audio" className="size-4 text-muted-foreground" />
    </div>

    <div className="flex items-center gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-foreground">
        <Play className="size-3.5" fill="currentColor" aria-hidden="true" />
      </span>
      <div
        className="flex h-8 min-w-0 flex-1 items-center justify-between gap-[3px]"
        aria-hidden="true"
      >
        {AUDIO_WAVEFORM_HEIGHTS.map((height, index) => (
          <span
            key={index}
            className="w-[3px] rounded-full bg-muted-foreground/60"
            style={{ height: `${height}%` }}
          />
        ))}
      </div>
    </div>

    <p className="truncate text-[10px] font-medium text-muted-foreground">{path}</p>
  </div>
);

type ArtifactGalleryThumbnailProps = { artifact: ArtifactListItemType };

/** The card's 16:9-ish cover: a generated thumbnail, or a type-toned cover fallback. */
export const ArtifactGalleryThumbnail = ({ artifact }: ArtifactGalleryThumbnailProps) => {
  const displayType = displayArtifactType(artifact);
  const thumbnail = useThumbnailUrl({
    source: {
      kind: 'artifact',
      artifactId: artifact.id,
      version: artifact.latestVersion ?? 1,
    },
    enabled: canPreviewArtifactThumbnail(artifact),
  });

  return (
    <div className="relative h-32 w-full overflow-hidden rounded-control border border-border/60">
      <MediaThumbnail
        src={thumbnail.data?.url}
        alt={artifact.name}
        isLoading={thumbnail.status === 'loading'}
        className="size-full"
        fallback={
          displayType === 'audio' ? (
            <AudioArtifactCover
              badge={artifactTypeBadge(artifact)}
              path={artifactFilePath(artifact)}
            />
          ) : (
            <div
              className={cn(
                'flex size-full flex-col justify-between p-3',
                TONES[displayType] ?? TONES.file,
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="rounded-pill bg-surface/80 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-foreground">
                  {artifactTypeBadge(artifact)}
                </span>
                <ArtifactTypeIcon type={displayType} className="size-4 opacity-70" />
              </div>
              <p className="line-clamp-2 text-xs font-semibold leading-snug opacity-80">
                {artifactFilePath(artifact)}
              </p>
            </div>
          )
        }
      />
      <span className="pointer-events-none absolute left-2 top-2 rounded-pill bg-surface/90 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-foreground shadow-xs">
        {artifactTypeBadge(artifact)}
      </span>
    </div>
  );
};
