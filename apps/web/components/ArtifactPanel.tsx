'use client';

import { useState } from 'react';
import type { ArtifactRefType } from '@nexus/types';
import { ArrowLeft, Check, Copy, Download, X } from 'lucide-react';

import { getArtifactDownloadUrl } from '@/api/artifacts';
import { ArtifactPreviewBody } from '@/components/ArtifactPreviewBody';
import { Button } from '@/components/ui/button';
import { useArtifactContent } from '@/hooks/useArtifactContent';
import {
  ArtifactCard,
  ArtifactTypeIcon,
  ARTIFACT_TYPE_LABELS,
  displayArtifactType,
} from './ArtifactCard';

type ArtifactListPanelProps = {
  artifacts: ArtifactRefType[];
  onOpen: (artifact: ArtifactRefType) => void;
  onClose: () => void;
};

/** The panel's default view: every artifact this conversation has produced. */
export const ArtifactListPanel = ({ artifacts, onOpen, onClose }: ArtifactListPanelProps) => (
  <div className="flex h-full min-h-0 flex-col">
    <header className="flex items-center gap-3 border-b border-border px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">Artifacts</p>
        <p className="text-xs text-muted-foreground">
          {artifacts.length === 1 ? '1 artifact' : `${artifacts.length} artifacts`}
        </p>
      </div>
      <Button variant="ghost" aria-label="Close" onClick={onClose}>
        <X className="size-4" />
      </Button>
    </header>

    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
      {artifacts.length === 0 ? (
        <p className="pt-6 text-center text-sm text-muted-foreground">
          No artifacts in this conversation yet.
        </p>
      ) : (
        artifacts.map((artifact) => (
          <ArtifactCard
            key={`${artifact.id}-${artifact.version}`}
            artifact={artifact}
            onOpen={onOpen}
          />
        ))
      )}
    </div>
  </div>
);

type ArtifactPanelProps = {
  artifact: ArtifactRefType;
  onClose: () => void;
  /** Returns to the artifact list; omitted when the panel is opened straight to one artifact. */
  onBack?: () => void;
};

/** Mount with `key={artifact.id}` so the version picker resets for each artifact. */
export const ArtifactPanel = ({ artifact, onClose, onBack }: ArtifactPanelProps) => {
  // `undefined` follows the newest version.
  const [selectedVersion, setSelectedVersion] = useState<number | undefined>();
  const [copied, setCopied] = useState(false);
  const { data, isLoading, isError, isText, preview } = useArtifactContent({
    artifactId: artifact.id,
    version: selectedVersion,
  });

  const copy = async () => {
    if (!data?.content) return;
    await navigator.clipboard.writeText(data.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const download = async () => {
    if (!data) return;
    const { url } = await getArtifactDownloadUrl({
      id: artifact.id,
      version: data.version,
    });
    const link = document.createElement('a');
    link.href = url;
    link.rel = 'noreferrer';
    link.click();
  };

  // A `.md`/`.mmd` filename decides the rendering, even if the model saved it as `code`.
  const displayType = displayArtifactType(artifact);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        {onBack && (
          <Button variant="ghost" aria-label="Back to artifacts" onClick={onBack}>
            <ArrowLeft className="size-4" />
          </Button>
        )}
        <ArtifactTypeIcon type={displayType} className="size-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{artifact.name}</p>
          <p className="text-xs text-muted-foreground">{ARTIFACT_TYPE_LABELS[displayType]}</p>
        </div>

        {data && data.versions.length > 1 && (
          <select
            aria-label="Version"
            className="h-8 rounded-lg border border-border bg-background px-2 text-sm"
            value={data.version}
            onChange={(event) => setSelectedVersion(Number(event.target.value))}
          >
            {data.versions.map(({ version }) => (
              <option key={version} value={version}>
                v{version}
              </option>
            ))}
          </select>
        )}

        <Button variant="ghost" aria-label="Download" disabled={!data} onClick={download}>
          <Download className="size-4" />
        </Button>
        <Button variant="ghost" aria-label="Copy" disabled={!data?.content} onClick={copy}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </Button>
        <Button variant="ghost" aria-label="Close" onClick={onClose}>
          <X className="size-4" />
        </Button>
      </header>

      <ArtifactPreviewBody
        name={artifact.name}
        data={data}
        isText={isText}
        preview={preview}
        isLoading={isLoading}
        isError={isError}
      />
    </div>
  );
};
