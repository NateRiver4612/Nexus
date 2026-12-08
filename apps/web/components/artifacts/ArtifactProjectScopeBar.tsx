'use client';

import { useMemo, useState, type ReactNode } from 'react';
import type { ArtifactListItemType, ProjectDetailListType } from '@nexus/types';
import { ChevronDown, Folder, Search } from 'lucide-react';
import { Popover } from 'radix-ui';

import { Input } from '@/components/ui/input';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { cn } from '@/lib/utils';

import { ArtifactMilestoneFilter } from './ArtifactMilestoneFilter';

const PROJECT_TINTS = [
  'bg-primary-soft text-primary-foreground',
  'bg-accent-secondary-soft text-accent-secondary-foreground',
  'bg-accent-tertiary-soft text-accent-tertiary-foreground',
  'bg-success-soft text-success-foreground',
  'bg-accent-soft text-accent-foreground',
] as const;

const STATUS_LABELS: Record<ProjectDetailListType[number]['status'], string> = {
  draft: 'Draft',
  active: 'Active',
  paused: 'Paused',
  archived: 'Archived',
  completed: 'Completed',
};

const tintFor = (tints: readonly string[], index: number) => tints[index % tints.length]!;

const projectPercent = (project: ProjectDetailListType[number]) =>
  project.numOfTasks > 0 ? Math.round((project.numOfCompletedTasks / project.numOfTasks) * 100) : 0;

const projectDescription = (project: ProjectDetailListType[number]) =>
  project.description?.trim() || project.summary?.overview || 'Project workspace';

type ScopeRowProps = {
  name: string;
  description: string;
  count: number;
  tint: string;
  selected: boolean;
  percent?: number | null;
  onSelect: () => void;
};

const ScopeRow = ({
  name,
  description,
  count,
  tint,
  selected,
  percent,
  onSelect,
}: ScopeRowProps) => (
  <button
    type="button"
    onClick={onSelect}
    className={cn(
      'flex w-full items-center gap-2.5 rounded-lg border px-2 py-1.5 text-left transition-colors',
      selected ? 'border-primary bg-primary-soft/50' : 'border-transparent hover:bg-muted',
    )}
  >
    <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', tint)}>
      <Folder className="size-4" aria-hidden="true" />
    </span>
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-1.5">
        <span className="truncate text-xs font-bold text-foreground">{name}</span>
        {typeof percent === 'number' && (
          <span className="shrink-0 text-[10px] font-semibold text-muted-foreground">
            {percent}%
          </span>
        )}
      </span>
      <span className="mt-0.5 block truncate text-[10px] font-medium text-muted-foreground">
        {description}
      </span>
    </span>
    <span className="shrink-0 rounded-pill bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
      {count} {count === 1 ? 'file' : 'files'}
    </span>
  </button>
);

type ArtifactProjectScopeBarProps = {
  projects: ProjectDetailListType | undefined;
  artifacts: ArtifactListItemType[];
  selectedProjectId: string;
  onSelectProject: (projectId: string) => void;
  selectedMilestoneId: string;
  onSelectMilestone: (milestoneId: string) => void;
  /** Rendered between the project picker and the milestone pills (e.g. the folder scope). */
  folderScope?: ReactNode;
};

/** Global artifacts scope: project picker + artifact-derived milestone pills. */
export const ArtifactProjectScopeBar = ({
  projects,
  artifacts,
  selectedProjectId,
  onSelectProject,
  selectedMilestoneId,
  onSelectMilestone,
  folderScope,
}: ArtifactProjectScopeBarProps) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const debouncedQuery = useDebouncedValue(query);

  const selectedProject = projects?.find((project) => project.id === selectedProjectId) ?? null;
  const isAll = !selectedProject;

  const totalArtifacts = useMemo(
    () => (projects ?? []).reduce((sum, project) => sum + project.numOfArtifacts, 0),
    [projects],
  );

  const filteredProjects = useMemo(() => {
    const term = debouncedQuery.trim().toLowerCase();
    if (!term) return projects ?? [];

    return (projects ?? []).filter((project) =>
      [project.name, projectDescription(project)].join(' ').toLowerCase().includes(term),
    );
  }, [projects, debouncedQuery]);

  // Milestones come from the loaded artifacts, so codes and counts reflect the current scope.
  const milestones = useMemo(() => {
    const byId = new Map<string, { id: string; title: string; count: number }>();

    for (const artifact of artifacts) {
      if (!artifact.milestoneId) continue;
      const current = byId.get(artifact.milestoneId);
      if (current) current.count += 1;
      else {
        byId.set(artifact.milestoneId, {
          id: artifact.milestoneId,
          title: artifact.milestoneTitle ?? 'Milestone',
          count: 1,
        });
      }
    }

    return [...byId.values()].map((milestone, index) => ({
      ...milestone,
      code: `M${index + 1}`,
    }));
  }, [artifacts]);

  const selectProject = (projectId: string) => {
    onSelectProject(projectId);
    setOpen(false);
    setQuery('');
  };

  const scopeCount = isAll ? (projects ? totalArtifacts : artifacts.length) : artifacts.length;

  return (
    <section className="flex items-center gap-3 rounded-item border border-border bg-surface p-2.5">
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            className="flex min-w-0 max-w-[22rem] items-center gap-2.5 rounded-item border border-border bg-surface px-2.5 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/70"
          >
            <span
              className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-control',
                isAll
                  ? 'bg-action text-action-foreground'
                  : 'bg-primary-soft text-primary-foreground',
              )}
            >
              <Folder className="size-4" aria-hidden="true" />
            </span>

            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-primary-foreground">
                  Project scope
                </span>
                <span className="inline-flex items-center gap-1 rounded-pill bg-primary-soft px-1.5 py-0.5 text-[9px] font-bold text-primary-foreground">
                  <span aria-hidden="true" className="size-1 rounded-full bg-success" />
                  {isAll ? 'Workspace' : STATUS_LABELS[selectedProject.status]}
                </span>
              </span>
              <span className="mt-0.5 flex items-center gap-1.5">
                <span className="truncate text-xs font-bold text-foreground">
                  {isAll ? 'All Projects' : selectedProject.name}
                </span>
                <span className="shrink-0 rounded border border-border px-1 text-[9px] font-bold text-muted-foreground">
                  {scopeCount}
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
            className="z-50 w-[24rem] rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-lg outline-none"
          >
            <div className="relative mb-1.5">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Jump to project..."
                aria-label="Filter projects"
                className="h-9 rounded-lg pl-8 text-xs"
              />
            </div>

            <div className="max-h-80 space-y-0.5 overflow-y-auto">
              <ScopeRow
                name="All Projects"
                description="Cross-project workspace vault"
                count={projects ? totalArtifacts : artifacts.length}
                tint="bg-action text-action-foreground"
                selected={isAll}
                onSelect={() => selectProject('')}
              />

              {filteredProjects.map((project, index) => (
                <ScopeRow
                  key={project.id}
                  name={project.name}
                  description={projectDescription(project)}
                  count={project.numOfArtifacts}
                  tint={tintFor(PROJECT_TINTS, index)}
                  percent={projectPercent(project)}
                  selected={project.id === selectedProjectId}
                  onSelect={() => selectProject(project.id)}
                />
              ))}

              {query && filteredProjects.length === 0 && (
                <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                  No projects match “{query}”.
                </p>
              )}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>

      {folderScope}

      <div aria-hidden="true" className="h-9 w-px shrink-0 bg-border" />

      <ArtifactMilestoneFilter
        milestones={milestones}
        totalCount={artifacts.length}
        selectedMilestoneId={selectedMilestoneId}
        onSelectMilestone={onSelectMilestone}
      />
    </section>
  );
};
