'use client';

import { useMemo, useState } from 'react';
import type { ArtifactFolderListType } from '@nexus/types';
import { ChevronDown, Folder, FolderOpen, Plus, Search } from 'lucide-react';
import { Popover } from 'radix-ui';

import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { cn } from '@/lib/utils';

import { CreateArtifactFolderDialog } from './CreateArtifactFolderDialog';

type FolderRowProps = {
  label: string;
  meta?: string;
  count: number;
  selected: boolean;
  all?: boolean;
  onSelect: () => void;
};

const FolderRow = ({ label, meta, count, selected, all = false, onSelect }: FolderRowProps) => {
  const Icon = all ? FolderOpen : Folder;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-lg border px-2 py-1.5 text-left transition-colors',
        selected ? 'border-primary bg-primary-soft/50' : 'border-transparent hover:bg-muted',
      )}
    >
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-lg',
          selected
            ? 'bg-primary-soft text-primary-foreground'
            : 'bg-accent-secondary-soft text-accent-secondary-foreground',
        )}
      >
        <Icon className="size-3.5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-bold text-foreground">{label}</span>
        {meta && (
          <span className="mt-0.5 block truncate text-[10px] font-medium text-muted-foreground">
            {meta}
          </span>
        )}
      </span>
      <span className="shrink-0 rounded-pill bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
        {count}
      </span>
    </button>
  );
};

type ArtifactFolderScopeProps = {
  projectId: string;
  folders: ArtifactFolderListType;
  isLoading?: boolean;
  /** `null` selects the "all files" view. */
  selectedFolderId: string | null;
  onSelectFolder: (folderId: string | null) => void;
  /** Per-folder artifact counts, keyed by folder id. */
  folderCounts: Record<string, number>;
  allCount: number;
};

/**
 * Compact folder scope card: a popover trigger beside the project scope that picks the
 * folder filter. Search sits at the top and "Create folder" at the bottom of the menu.
 */
export const ArtifactFolderScope = ({
  projectId,
  folders,
  isLoading = false,
  selectedFolderId,
  onSelectFolder,
  folderCounts,
  allCount,
}: ArtifactFolderScopeProps) => {
  const [open, setOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [query, setQuery] = useState('');

  const debouncedQuery = useDebouncedValue(query);

  const selectedFolder = folders.find((folder) => folder.id === selectedFolderId) ?? null;
  const selectedName = selectedFolder?.name ?? 'All files';
  const selectedCount = selectedFolder ? (folderCounts[selectedFolder.id] ?? 0) : allCount;

  const filteredFolders = useMemo(() => {
    const term = debouncedQuery.trim().toLowerCase();
    if (!term) return folders;

    return folders.filter((folder) =>
      [folder.name, folder.slug].join(' ').toLowerCase().includes(term),
    );
  }, [folders, debouncedQuery]);

  const selectFolder = (folderId: string | null) => {
    onSelectFolder(folderId);
    setOpen(false);
    setQuery('');
  };

  const openCreateDialog = () => {
    setOpen(false);
    setCreateOpen(true);
  };

  return (
    <>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            className="flex min-w-0 max-w-[20rem] items-center gap-2.5 rounded-item border border-border bg-surface px-2.5 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/70"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-accent-secondary-soft text-accent-secondary-foreground">
              <FolderOpen className="size-4" aria-hidden="true" />
            </span>

            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-accent-secondary-foreground">
                  Project folder
                </span>
                <span className="inline-flex items-center gap-1 rounded-pill bg-accent-secondary-soft px-1.5 py-0.5 text-[9px] font-bold text-accent-secondary-foreground">
                  {folders.length} {folders.length === 1 ? 'folder' : 'folders'}
                </span>
              </span>
              <span className="mt-0.5 flex items-center gap-1.5">
                <span className="truncate text-xs font-bold text-foreground">{selectedName}</span>
                <span className="shrink-0 rounded border border-border px-1 text-[9px] font-bold text-muted-foreground">
                  {selectedCount}
                </span>
              </span>
            </span>

            <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </Popover.Trigger>

        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={6}
            className="z-50 flex max-h-[24rem] w-[22rem] flex-col rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-lg outline-none"
          >
            <div className="relative mb-1.5">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find a folder..."
                aria-label="Filter folders"
                className="h-9 rounded-lg pl-8 text-xs"
              />
            </div>

            <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
              <FolderRow
                label="All files"
                count={allCount}
                selected={selectedFolderId === null}
                all
                onSelect={() => selectFolder(null)}
              />

              {isLoading
                ? [0, 1, 2].map((index) => (
                    <Skeleton key={index} className="h-10 w-full rounded-lg" />
                  ))
                : filteredFolders.map((folder) => (
                    <FolderRow
                      key={folder.id}
                      label={folder.name}
                      meta={`${folder.slug}/`}
                      count={folderCounts[folder.id] ?? 0}
                      selected={selectedFolderId === folder.id}
                      onSelect={() => selectFolder(folder.id)}
                    />
                  ))}

              {!isLoading && query && filteredFolders.length === 0 && (
                <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                  No folders match “{query}”.
                </p>
              )}
            </div>

            <div className="mt-1.5 border-t border-border pt-1.5">
              <button
                type="button"
                onClick={openCreateDialog}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-foreground transition-colors hover:bg-muted"
              >
                <Plus className="size-3.5 shrink-0" aria-hidden="true" />
                Create folder
              </button>
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>

      <CreateArtifactFolderDialog
        projectId={projectId}
        open={createOpen}
        onOpenChange={setCreateOpen}
      />
    </>
  );
};
