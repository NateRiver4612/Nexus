'use client';

import { useState } from 'react';
import type { ArtifactListItemType } from '@nexus/types';
import { Check, ChevronDown, Folder } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useGetArtifactFolders } from '@/hooks/useArtifactFolders';
import { useUpdateArtifact } from '@/hooks/useArtifacts';
import { toastError } from '@/lib/toast';
import { cn } from '@/lib/utils';

type ArtifactFolderMenuProps = {
  artifact: ArtifactListItemType;
  className?: string;
};

/** Folder pill that opens a menu for moving the artifact within its own project. */
export const ArtifactFolderMenu = ({ artifact, className }: ArtifactFolderMenuProps) => {
  const [open, setOpen] = useState(false);
  // Cards in the all-projects view belong to different projects, so each fetches its own;
  // React Query dedupes shared project keys and this only fetches once the menu opens.
  const { data: folders, isLoading } = useGetArtifactFolders({
    variables: artifact.projectId,
    options: { enabled: open },
  });
  const { mutate: updateArtifact, isPending: isMoving } = useUpdateArtifact();

  const moveToFolder = (folderId: string | null) => {
    if (folderId === artifact.folderId) return;
    updateArtifact({ id: artifact.id, input: { folderId } }, { onError: toastError });
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Move to folder"
          disabled={isMoving}
          className={cn(
            'inline-flex min-w-0 max-w-full items-center gap-1 rounded-pill bg-accent-secondary-soft px-2 py-0.5 text-[10px] font-bold text-accent-secondary-foreground transition-colors hover:bg-accent-secondary-soft/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/70 disabled:opacity-60',
            className,
          )}
        >
          <Folder className="size-2.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{artifact.folderName ?? 'Unfiled'}</span>
          <ChevronDown className="size-2.5 shrink-0" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>Move to folder</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => moveToFolder(null)}>
          <span className="flex-1">Unfiled</span>
          {artifact.folderId === null && <Check className="size-3.5" />}
        </DropdownMenuItem>
        {isLoading ? (
          <DropdownMenuItem disabled>Loading folders…</DropdownMenuItem>
        ) : (
          folders?.map((folder) => (
            <DropdownMenuItem key={folder.id} onSelect={() => moveToFolder(folder.id)}>
              <span className="flex-1 truncate">{folder.name}</span>
              {artifact.folderId === folder.id && <Check className="size-3.5" />}
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
