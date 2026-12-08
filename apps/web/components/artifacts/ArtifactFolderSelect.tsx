'use client';

import { ChevronDown, Folder } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

type ArtifactFolderSelectProps = {
  folderId: string | null;
  folderName: string | null;
  folders: { id: string; name: string }[] | undefined;
  isMoving: boolean;
  onMoveToFolder: (folderId: string | null) => void;
};

/** Move-to-folder picker styled to match the version select (accent row, no check icon). */
export const ArtifactFolderSelect = ({
  folderId,
  folderName,
  folders,
  isMoving,
  onMoveToFolder,
}: ArtifactFolderSelectProps) => {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Move to folder"
          disabled={isMoving}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/70 disabled:opacity-60"
        >
          <Folder className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="max-w-32 truncate">{folderName ?? 'Unfiled'}</span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Move to folder</DropdownMenuLabel>
        <DropdownMenuItem
          onSelect={() => onMoveToFolder(null)}
          className={cn(folderId === null && 'bg-accent')}
        >
          <span className={cn('flex-1', folderId === null && 'font-semibold')}>Unfiled</span>
        </DropdownMenuItem>
        {folders?.map((folder) => {
          const isCurrent = folder.id === folderId;

          return (
            <DropdownMenuItem
              key={folder.id}
              onSelect={() => onMoveToFolder(folder.id)}
              className={cn(isCurrent && 'bg-accent')}
            >
              <span className={cn('flex-1 truncate', isCurrent && 'font-semibold')}>
                {folder.name}
              </span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
