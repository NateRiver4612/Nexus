'use client';

import type { ArtifactContentType, ArtifactListItemType, ArtifactRefType } from '@nexus/types';
import { Check, Copy, Download } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { ARTIFACT_TYPE_LABELS } from '@/components/ArtifactCard';
import { artifactFilePath, artifactTypeBadge, artifactVersionLabel } from '@/lib/artifact';
import { cn } from '@/lib/utils';

import { ArtifactFolderSelect } from './ArtifactFolderSelect';
import { ArtifactVersionSelect } from './ArtifactVersionSelect';

const STATUS_TONES: Record<ArtifactListItemType['status'], string> = {
  ready: 'bg-success-soft text-success-foreground',
  queued: 'bg-muted text-muted-foreground',
  generating: 'bg-accent-soft text-accent-foreground',
  failed: 'bg-destructive/10 text-destructive',
};

const statusLabel = (status: ArtifactListItemType['status']) =>
  status.charAt(0).toUpperCase() + status.slice(1);

type ArtifactStudioHeaderProps = {
  artifact: ArtifactListItemType;
  data: ArtifactContentType | undefined;
  displayType: ArtifactRefType['type'];
  folders: { id: string; name: string }[] | undefined;
  isMoving: boolean;
  copied: boolean;
  onSelectVersion: (version: number) => void;
  onMoveToFolder: (folderId: string | null) => void;
  onCopy: () => void;
  onDownload: () => void;
};

export const ArtifactStudioHeader = ({
  artifact,
  data,
  displayType,
  folders,
  isMoving,
  copied,
  onSelectVersion,
  onMoveToFolder,
  onCopy,
  onDownload,
}: ArtifactStudioHeaderProps) => {
  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
      <span className="shrink-0 rounded-pill bg-action px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-action-foreground">
        {artifactTypeBadge(artifact)}
      </span>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-foreground">{artifact.name}</p>
        <p className="truncate text-[11px] font-medium text-muted-foreground">
          {ARTIFACT_TYPE_LABELS[displayType]} · {artifactFilePath(artifact)}
        </p>
      </div>

      {data && data.versions.length > 1 && (
        <ArtifactVersionSelect
          versions={data.versions}
          currentVersion={data.version}
          onSelect={onSelectVersion}
        />
      )}

      <ArtifactFolderSelect
        folderId={artifact.folderId}
        folderName={artifact.folderName}
        folders={folders}
        isMoving={isMoving}
        onMoveToFolder={onMoveToFolder}
      />

      <span
        className={cn(
          'shrink-0 rounded-pill px-2.5 py-0.5 text-[10px] font-bold',
          STATUS_TONES[artifact.status],
        )}
      >
        {statusLabel(artifact.status)} · {artifactVersionLabel(artifact)}
      </span>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label="Download"
        disabled={!data}
        onClick={onDownload}
      >
        <Download className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label="Copy"
        disabled={!data?.content}
        onClick={onCopy}
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      </Button>
    </header>
  );
};
