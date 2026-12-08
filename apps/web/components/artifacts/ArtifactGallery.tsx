'use client';

import type { ArtifactListItemType } from '@nexus/types';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { ArtifactGalleryCard } from './ArtifactGalleryCard';

const GRID_CLASS = 'grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-8';

const GalleryCardSkeleton = () => (
  <div className="flex flex-col gap-3 rounded-item border border-border bg-surface p-3">
    <Skeleton className="h-32 w-full rounded-control" />
    <div className="flex gap-1.5">
      <Skeleton className="h-4 w-24 rounded-pill" />
      <Skeleton className="ml-auto h-4 w-16 rounded-pill" />
    </div>
    <div className="space-y-1.5">
      <Skeleton className="h-3 w-1/3" />
      <Skeleton className="h-4 w-4/5" />
      <Skeleton className="h-3 w-full" />
    </div>
    <div className="flex items-center justify-between border-t border-border pt-2.5">
      <Skeleton className="h-3 w-20" />
      <Skeleton className="h-3 w-12" />
    </div>
  </div>
);

type ArtifactGalleryProps = {
  artifacts: ArtifactListItemType[];
  isLoading?: boolean;
  onInspect: (artifact: ArtifactListItemType) => void;
  /** `M1…Mn` milestone codes keyed by milestone id, for the card footer. */
  milestoneCodes?: Record<string, string>;
  emptyMessage?: string;
  className?: string;
};

export const ArtifactGallery = ({
  artifacts,
  isLoading = false,
  onInspect,
  milestoneCodes,
  emptyMessage = 'No artifacts match these filters yet.',
  className,
}: ArtifactGalleryProps) => {
  if (isLoading) {
    return (
      <div className={cn(GRID_CLASS, className)}>
        {Array.from({ length: 6 }, (_, index) => (
          <GalleryCardSkeleton key={index} />
        ))}
      </div>
    );
  }

  if (artifacts.length === 0) {
    return (
      <p
        className={cn(
          'rounded-item border border-dashed border-border bg-surface-secondary p-8 text-center text-sm text-muted-foreground',
          className,
        )}
      >
        {emptyMessage}
      </p>
    );
  }

  return (
    <div className={cn(GRID_CLASS, className)}>
      {artifacts.map((artifact) => (
        <ArtifactGalleryCard
          key={artifact.id}
          artifact={artifact}
          onInspect={onInspect}
          milestoneCode={artifact.milestoneId ? milestoneCodes?.[artifact.milestoneId] : undefined}
        />
      ))}
    </div>
  );
};
