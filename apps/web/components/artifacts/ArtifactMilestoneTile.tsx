import type { ArtifactListItemType } from '@nexus/types';
import { Flag } from 'lucide-react';
import Link from 'next/link';

type ArtifactMilestoneTileProps = {
  artifact: ArtifactListItemType;
  /** `M1…Mn` code for the artifact's milestone, from the gallery's derived ordering. */
  milestoneCode?: string;
};

/** Footer milestone: links to the artifact's task chat, or plain text when unlinked. */
export const ArtifactMilestoneTile = ({ artifact, milestoneCode }: ArtifactMilestoneTileProps) => {
  const label = artifact.milestoneTitle ?? artifact.taskTitle ?? null;

  if (!label) {
    return (
      <span className="min-w-0 truncate text-xs font-semibold text-muted-foreground">
        No milestone
      </span>
    );
  }

  const text = milestoneCode ? `${milestoneCode}: ${label}` : label;
  const content = (
    <>
      <Flag className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{text}</span>
    </>
  );

  if (artifact.taskId) {
    return (
      <Link
        href={`/tasks/${artifact.taskId}?tab=assistant`}
        className="inline-flex min-w-0 items-center gap-1.5 text-xs font-bold text-[#08459d] hover:underline"
      >
        {content}
      </Link>
    );
  }

  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-bold text-[#08459d]">
      {content}
    </span>
  );
};
