'use client';

import { cn } from '@/lib/utils';

const MILESTONE_TINTS = [
  'bg-success-soft text-success-foreground',
  'bg-primary-soft text-primary-foreground',
  'bg-accent-secondary-soft text-accent-secondary-foreground',
  'bg-muted text-muted-foreground',
  'bg-accent-tertiary-soft text-accent-tertiary-foreground',
] as const;

const tintFor = (tints: readonly string[], index: number) => tints[index % tints.length]!;

export type ArtifactMilestoneFilterItem = {
  id: string;
  title: string;
  code: string;
  count: number;
};

type ArtifactMilestoneFilterProps = {
  milestones: ArtifactMilestoneFilterItem[];
  totalCount: number;
  selectedMilestoneId: string;
  onSelectMilestone: (milestoneId: string) => void;
};

/** Horizontal milestone pills: "All" plus one M-code/title/count pill per milestone. */
export const ArtifactMilestoneFilter = ({
  milestones,
  totalCount,
  selectedMilestoneId,
  onSelectMilestone,
}: ArtifactMilestoneFilterProps) => {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-widest text-muted-foreground">
        Milestones
      </span>

      <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
        <button
          type="button"
          aria-pressed={!selectedMilestoneId}
          onClick={() => onSelectMilestone('')}
          className={cn(
            'shrink-0 rounded-pill px-3 py-1.5 text-[11px] font-bold transition-colors',
            !selectedMilestoneId
              ? 'bg-action text-action-foreground shadow-xs'
              : 'border border-border bg-surface text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          All ({totalCount})
        </button>

        {milestones.map((milestone, index) => {
          const active = milestone.id === selectedMilestoneId;

          return (
            <button
              key={milestone.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectMilestone(milestone.id)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-pill border px-1.5 py-1 text-[11px] font-semibold transition-colors',
                active
                  ? 'border-action bg-action text-action-foreground'
                  : 'border-border bg-surface text-foreground hover:bg-muted',
              )}
            >
              <span
                className={cn(
                  'rounded px-1.5 py-0.5 text-[9px] font-extrabold',
                  tintFor(MILESTONE_TINTS, index),
                )}
              >
                {milestone.code}
              </span>
              <span className="max-w-40 truncate">{milestone.title}</span>
              <span
                className={cn(
                  'flex size-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold',
                  active
                    ? 'bg-action-foreground/15 text-action-foreground'
                    : 'bg-action text-action-foreground',
                )}
              >
                {milestone.count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
