'use client';

import type { ArtifactVersionType } from '@nexus/types';
import { ChevronDown } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatArtifactBytes } from '@/lib/artifact';
import { cn } from '@/lib/utils';

type ArtifactVersionSelectProps = {
  versions: ArtifactVersionType[];
  currentVersion: number;
  onSelect: (version: number) => void;
};

/** Compact version picker: `v3 ▾` opening the version list with the current one checked. */
export const ArtifactVersionSelect = ({
  versions,
  currentVersion,
  onSelect,
}: ArtifactVersionSelectProps) => {
  // The list is newest-first, so the first entry is the latest version.
  const latestVersion = versions[0]?.version;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Select version"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/70"
        >
          v{currentVersion}
          <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Version history</DropdownMenuLabel>
        {versions.map((version) => {
          const isCurrent = version.version === currentVersion;
          const isLatest = version.version === latestVersion;
          const size = formatArtifactBytes(version.size);

          return (
            <DropdownMenuItem
              key={version.id}
              onSelect={() => onSelect(version.version)}
              className={cn('gap-2', isCurrent && 'bg-accent')}
            >
              <span className="flex min-w-0 flex-1 items-center gap-1.5">
                <span className={cn(isCurrent && 'font-semibold')}>v{version.version}</span>
                {isLatest && (
                  <span className="rounded-pill bg-success-soft px-1.5 py-0.5 text-[9px] font-bold text-success-foreground">
                    Latest
                  </span>
                )}
              </span>
              {size && (
                <span className="shrink-0 text-[10px] font-medium text-muted-foreground">
                  {size}
                </span>
              )}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
