'use client';

import type { DeliverableType } from '@nexus/types';
import { DELIVERABLE_KIND_ICONS } from '@nexus/zod-schemas/constants';
import {
  ArrowUpRight,
  ChevronRight,
  CircleCheck,
  Clock,
  FileText,
  MessageSquare,
  Sparkles,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

type ArtifactStatus = NonNullable<DeliverableType['artifactStatus']>;

type KindMeta = {
  /** Short label for the derived subtitle, e.g. "Technical Report". */
  label: string;
  hint: string;
  /** Icon-badge tint; uses the same theme tokens as the rest of the workspace. */
  className: string;
};

const KIND_META: Record<DeliverableType['kind'], KindMeta> = {
  report: {
    label: 'Technical Report',
    hint: 'Structured findings & decisions',
    className: 'bg-surface-secondary text-foreground',
  },
  study_guide: {
    label: 'Study Guide',
    hint: 'Structured notes & synthesis',
    className: 'bg-accent-soft text-accent-foreground',
  },
  diagram: {
    label: 'Mermaid Diagram',
    hint: 'Visual architecture & flow',
    className: 'bg-accent-secondary-soft text-accent-secondary-foreground',
  },
  code: {
    label: 'Source Code',
    hint: 'Implementation starter',
    className: 'bg-primary-soft text-primary-foreground',
  },
};

type StatusMeta = {
  label: string;
  className: string;
  icon: LucideIcon;
};

/** Pill for a deliverable that has an artifact; a null status (no artifact yet) shows "Planned". */
const STATUS_META: Record<ArtifactStatus, StatusMeta> = {
  queued: {
    label: 'Queued',
    className: 'border-border bg-muted text-muted-foreground',
    icon: Clock,
  },
  generating: {
    label: 'Generating',
    className: 'border-primary/30 bg-primary-soft text-primary-foreground',
    icon: Sparkles,
  },
  // A ready artifact is the deliverable's generated output.
  ready: {
    label: 'Generated',
    className: 'border-success/30 bg-success-soft text-success-foreground',
    icon: CircleCheck,
  },
  failed: {
    label: 'Failed',
    className: 'border-destructive/25 bg-destructive/10 text-destructive',
    icon: TriangleAlert,
  },
};

const PLANNED_META: StatusMeta = {
  label: 'Planned',
  className: 'border-border bg-muted text-muted-foreground',
  icon: Clock,
};

const StatusPill = ({ status }: { status: StatusMeta }) => {
  const Icon = status.icon;

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-pill border px-2.5 py-0.5 text-[11px] font-bold',
        status.className,
      )}
    >
      <Icon className="size-3" aria-hidden="true" />
      {status.label}
    </span>
  );
};

/** The strip under the description: generated output vs. the prompt that will produce it. */
const getPromptText = (deliverable: DeliverableType) =>
  deliverable.artifactId
    ? 'Created in AI Workspace · Ready to view'
    : `Prompt: "Generate ${deliverable.name} — ${deliverable.description}"`;

const DeliverableCardSkeleton = () => (
  <div className="flex h-full flex-col gap-3.5 rounded-item border border-border bg-surface p-5">
    <div className="flex items-start gap-3">
      <Skeleton className="size-9 shrink-0 rounded-control" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-3 w-1/2" />
      </div>
      <Skeleton className="h-5 w-16 rounded-pill" />
    </div>
    <div className="space-y-1.5">
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-4/5" />
    </div>
    <Skeleton className="mt-auto h-8 w-full rounded-control" />
    <Skeleton className="h-8 w-32 rounded-pill" />
  </div>
);

const ProjectDeliverablesSkeleton = ({
  className,
  showActions,
}: {
  className?: string;
  showActions: boolean;
}) => {
  const count = showActions ? 4 : 3;

  return (
    <div
      className={cn(
        showActions ? 'grid grid-cols-1 gap-4 md:grid-cols-2' : 'flex flex-col gap-3',
        className,
      )}
    >
      {Array.from({ length: count }, (_, index) => (
        <DeliverableCardSkeleton key={index} />
      ))}
    </div>
  );
};

type ProjectDeliverablesProps = {
  deliverables?: DeliverableType[];
  className?: string;
  isLoading?: boolean;
  /** Show the Generate/Open actions. Off in the onboarding preview, on in the workspace. */
  showActions?: boolean;
};

export const ProjectDeliverables = ({
  deliverables = [],
  className,
  isLoading = false,
  showActions = false,
}: ProjectDeliverablesProps) => {
  const router = useRouter();

  if (isLoading) {
    return <ProjectDeliverablesSkeleton className={className} showActions={showActions} />;
  }

  if (deliverables.length === 0) {
    return (
      <p
        className={cn(
          'rounded-item border border-dashed border-border bg-surface-secondary p-6 text-center text-xs font-semibold text-muted-foreground',
          className,
        )}
      >
        No deliverables selected yet.
      </p>
    );
  }

  const openArtifact = (deliverable: DeliverableType) => {
    if (!deliverable.artifactId) return;
    router.push(`/projects/${deliverable.projectId}/assistant?artifact=${deliverable.artifactId}`);
  };

  const generateInChat = (deliverable: DeliverableType) => {
    router.push(
      `/projects/${deliverable.projectId}/assistant?deliverable=${deliverable.id}&name=${encodeURIComponent(deliverable.name)}`,
    );
  };

  return (
    <div
      className={cn(
        showActions
          ? 'grid grid-cols-1 gap-4 md:grid-cols-2'
          : 'no-scrollbar flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto pr-1',
        className,
      )}
    >
      {deliverables.map((deliverable) => {
        const Icon: LucideIcon = DELIVERABLE_KIND_ICONS[deliverable.kind] ?? FileText;
        const kind = KIND_META[deliverable.kind];
        const status = deliverable.artifactStatus
          ? STATUS_META[deliverable.artifactStatus]
          : PLANNED_META;

        return (
          <article
            key={deliverable.id}
            className="flex h-full flex-col gap-3.5 rounded-item border border-border bg-surface p-5"
          >
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-control border border-border/60',
                  kind.className,
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
              </span>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold leading-snug text-foreground">
                  {deliverable.name}
                </p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-muted-foreground">
                  {kind.label} · {kind.hint}
                </p>
              </div>

              <StatusPill status={status} />
            </div>

            <p className="line-clamp-2 text-xs font-medium leading-relaxed text-muted-foreground">
              {deliverable.description}
            </p>

            <div className="mt-auto flex flex-col gap-3 pt-1">
              <div className="flex items-center gap-2 rounded-control border border-border bg-surface-secondary px-3 py-2 text-[11px] font-medium text-muted-foreground">
                <MessageSquare className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{getPromptText(deliverable)}</span>
              </div>

              {showActions && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {deliverable.artifactId ? (
                    <>
                      <Button size="sm" onClick={() => openArtifact(deliverable)}>
                        Open Artifact
                        <ArrowUpRight className="size-3.5" />
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => generateInChat(deliverable)}>
                        <Sparkles className="size-3.5" />
                        Regenerate in Chat
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" onClick={() => generateInChat(deliverable)}>
                      <Sparkles className="size-3.5" />
                      Generate in AI Chat
                      <ChevronRight className="size-3.5" />
                    </Button>
                  )}
                </div>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
};

export default ProjectDeliverables;
