'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ArtifactListItemType } from '@nexus/types';
import { Columns2, LayoutGrid, Search } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { useGetArtifactFolders } from '@/hooks/useArtifactFolders';
import { useGetArtifacts } from '@/hooks/useArtifacts';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useGetProjects } from '@/hooks/useProjects';
import {
  ARTIFACT_CATEGORIES,
  artifactDisplayTitle,
  artifactMatchesCategory,
  type ArtifactCategory,
} from '@/lib/artifact';
import { cn } from '@/lib/utils';

import { ArtifactFolderScope } from './ArtifactFolderScope';
import { ArtifactGallery } from './ArtifactGallery';
import { ArtifactMilestoneFilter } from './ArtifactMilestoneFilter';
import { ArtifactProjectScopeBar } from './ArtifactProjectScopeBar';
import { ArtifactStudioSplit } from './ArtifactStudioSplit';

type ViewMode = 'grid' | 'split';

const VIEW_OPTIONS: { value: ViewMode; label: string; icon: typeof LayoutGrid }[] = [
  { value: 'grid', label: 'Gallery Grid', icon: LayoutGrid },
  { value: 'split', label: 'Studio Split', icon: Columns2 },
];

type ArtifactsViewProps = {
  /** Omit for the workspace-wide page. */
  projectId?: string;
  /** Deep-linked artifact from the URL, when the page syncs selection. */
  requestedArtifactId?: string | null;
  onArtifactIdChange?: (artifactId: string | null) => void;
};

export const ArtifactsView = ({
  projectId,
  requestedArtifactId,
  onArtifactIdChange,
}: ArtifactsViewProps) => {
  const isGlobal = !projectId;

  const [view, setView] = useState<ViewMode>(requestedArtifactId ? 'split' : 'grid');
  const [category, setCategory] = useState<ArtifactCategory>('all');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedMilestoneId, setSelectedMilestoneId] = useState('');
  const [search, setSearch] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(
    requestedArtifactId ?? null,
  );

  const debouncedSearch = useDebouncedValue(search);

  const effectiveProjectId = projectId ?? (selectedProjectId || undefined);

  const { data: projects } = useGetProjects();
  const { data: artifacts, isLoading } = useGetArtifacts({ projectId: effectiveProjectId });
  const { data: folders, isLoading: isFoldersLoading } = useGetArtifactFolders({
    variables: effectiveProjectId ?? '',
    options: { enabled: Boolean(effectiveProjectId) },
  });

  // Folder/milestone/file selections belong to one project; reset when the scope changes.
  useEffect(() => {
    setSelectedFolderId(null);
    setSelectedMilestoneId('');
    setSelectedArtifactId(null);
  }, [effectiveProjectId]);

  // External links (search, shared URL) select the artifact even if current filters hide it.
  useEffect(() => {
    if (!requestedArtifactId) return;
    if (requestedArtifactId !== selectedArtifactId) {
      setCategory('all');
      setSelectedFolderId(null);
      setSelectedMilestoneId('');
      setSearch('');
    }
    setSelectedArtifactId(requestedArtifactId);
    setView('split');
  }, [requestedArtifactId, selectedArtifactId]);

  // Drop an unknown deep-linked id once this project's artifacts have loaded.
  useEffect(() => {
    if (!requestedArtifactId || artifacts === undefined) return;
    if (artifacts.some((artifact) => artifact.id === requestedArtifactId)) return;

    setSelectedArtifactId(null);
    setView('grid');
    onArtifactIdChange?.(null);
  }, [artifacts, requestedArtifactId, onArtifactIdChange]);

  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const artifact of artifacts ?? []) {
      if (artifact.folderId) counts[artifact.folderId] = (counts[artifact.folderId] ?? 0) + 1;
    }
    return counts;
  }, [artifacts]);

  // Milestones are derived from the loaded artifacts, so the filter only offers real links.
  // `code` mirrors the scope bar's `M1…Mn` numbering so the gallery tile can show it.
  const milestones = useMemo(() => {
    const byId = new Map<string, { id: string; title: string; count: number }>();
    for (const artifact of artifacts ?? []) {
      if (!artifact.milestoneId || !artifact.milestoneTitle) continue;
      const current = byId.get(artifact.milestoneId);
      if (current) current.count += 1;
      else {
        byId.set(artifact.milestoneId, {
          id: artifact.milestoneId,
          title: artifact.milestoneTitle,
          count: 1,
        });
      }
    }
    return [...byId.values()].map((milestone, index) => ({
      ...milestone,
      code: `M${index + 1}`,
    }));
  }, [artifacts]);

  const milestoneCodes = useMemo(
    () =>
      Object.fromEntries(milestones.map((milestone) => [milestone.id, milestone.code] as const)),
    [milestones],
  );

  const visibleArtifacts = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase();

    return (artifacts ?? []).filter((artifact) => {
      if (!artifactMatchesCategory(artifact, category)) return false;
      if (selectedFolderId && artifact.folderId !== selectedFolderId) return false;
      if (selectedMilestoneId && artifact.milestoneId !== selectedMilestoneId) return false;
      if (!query) return true;

      const haystack = [
        artifact.name,
        artifactDisplayTitle(artifact),
        artifact.folderName,
        artifact.deliverableDescription,
        artifact.milestoneTitle,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    });
  }, [artifacts, category, selectedFolderId, selectedMilestoneId, debouncedSearch]);

  const selectArtifact = (artifactId: string | null) => {
    setSelectedArtifactId(artifactId);
    onArtifactIdChange?.(artifactId);
  };

  const changeView = (next: ViewMode) => {
    setView(next);
    if (next === 'grid') onArtifactIdChange?.(null);
    else if (selectedArtifactId) onArtifactIdChange?.(selectedArtifactId);
  };

  const inspect = (artifact: ArtifactListItemType) => {
    selectArtifact(artifact.id);
    setView('split');
  };

  const title = isGlobal ? 'Artifacts' : 'Project Artifacts & Folders';
  const subtitle = isGlobal
    ? 'Everything you have created across projects — preview, edit, and organize.'
    : 'Organize specs, schemas, and AI transcripts into folders with rich previews.';

  return (
    <div
      className={cn('flex flex-col gap-4', view === 'split' && 'lg:h-full lg:min-h-full lg:flex-1')}
    >
      <div className="flex flex-wrap items-end justify-between gap-3 lg:shrink-0">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>

        <div className="flex items-center gap-1 rounded-pill border border-border bg-surface p-1">
          {VIEW_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = view === option.value;

            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => changeView(option.value)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-xs font-semibold transition-colors',
                  active
                    ? 'bg-action text-action-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {isGlobal && (
        <div className="lg:shrink-0">
          <ArtifactProjectScopeBar
            projects={projects}
            artifacts={artifacts ?? []}
            selectedProjectId={selectedProjectId}
            onSelectProject={setSelectedProjectId}
            selectedMilestoneId={selectedMilestoneId}
            onSelectMilestone={setSelectedMilestoneId}
            folderScope={
              effectiveProjectId ? (
                <ArtifactFolderScope
                  projectId={effectiveProjectId}
                  folders={folders ?? []}
                  isLoading={isFoldersLoading}
                  selectedFolderId={selectedFolderId}
                  onSelectFolder={setSelectedFolderId}
                  folderCounts={folderCounts}
                  allCount={artifacts?.length ?? 0}
                />
              ) : undefined
            }
          />
        </div>
      )}

      {projectId && (
        <div className="lg:shrink-0">
          <section className="flex items-center gap-3 rounded-item border border-border bg-surface p-2.5">
            <ArtifactFolderScope
              projectId={projectId}
              folders={folders ?? []}
              isLoading={isFoldersLoading}
              selectedFolderId={selectedFolderId}
              onSelectFolder={setSelectedFolderId}
              folderCounts={folderCounts}
              allCount={artifacts?.length ?? 0}
            />

            <div aria-hidden="true" className="h-9 w-px shrink-0 bg-border" />

            <ArtifactMilestoneFilter
              milestones={milestones}
              totalCount={artifacts?.length ?? 0}
              selectedMilestoneId={selectedMilestoneId}
              onSelectMilestone={setSelectedMilestoneId}
            />
          </section>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
          {ARTIFACT_CATEGORIES.map((item) => {
            const active = category === item.value;

            return (
              <button
                key={item.value}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(item.value)}
                className={cn(
                  'shrink-0 rounded-pill px-3 py-1.5 text-xs font-semibold transition-colors',
                  active
                    ? 'bg-action text-action-foreground shadow-xs'
                    : 'border border-border bg-surface text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Filter files or markdown..."
              aria-label="Filter artifacts"
              className="h-8 w-56 pl-8 text-xs"
            />
          </div>
        </div>
      </div>

      {view === 'grid' ? (
        <ArtifactGallery
          artifacts={visibleArtifacts}
          isLoading={isLoading}
          onInspect={inspect}
          milestoneCodes={milestoneCodes}
        />
      ) : (
        <ArtifactStudioSplit
          artifacts={visibleArtifacts}
          isLoading={isLoading}
          selectedArtifactId={selectedArtifactId}
          onSelectArtifact={(artifact) => selectArtifact(artifact.id)}
        />
      )}
    </div>
  );
};
