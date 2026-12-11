'use client';

import { useEffect, useState } from 'react';
import type { ArtifactListItemType } from '@nexus/types';
import { Eye, PencilLine, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

import { getArtifactDownloadUrl } from '@/api/artifacts';
import { ArtifactPreviewBody } from '@/components/ArtifactPreviewBody';
import { ArtifactTypeIcon, displayArtifactType } from '@/components/ArtifactCard';
import { Button } from '@/components/ui/button';
import { useGetArtifactFolders } from '@/hooks/useArtifactFolders';
import { useSaveArtifactVersion, useUpdateArtifact } from '@/hooks/useArtifacts';
import { useArtifactContent } from '@/hooks/useArtifactContent';
import { isEditableArtifact } from '@/lib/artifact';
import { toastError } from '@/lib/toast';
import { cn } from '@/lib/utils';

import { ArtifactStudioEditor } from './ArtifactStudioEditor';
import { ArtifactStudioHeader } from './ArtifactStudioHeader';
import { ArtifactStudioRefine } from './ArtifactStudioRefine';

type StudioMode = 'source' | 'refine';
type SourceView = 'preview' | 'edit';

const SOURCE_OPTIONS: { value: SourceView; label: string; icon: typeof Eye }[] = [
  { value: 'preview', label: 'Preview', icon: Eye },
  { value: 'edit', label: 'Edit Source', icon: PencilLine },
];

/** Right pane: owns the content query, version selection, draft, and source/refine modes. */
export const ArtifactStudioPane = ({ artifact }: { artifact: ArtifactListItemType }) => {
  // `undefined` follows the newest version.
  const [selectedVersion, setSelectedVersion] = useState<number | undefined>();
  const [mode, setMode] = useState<StudioMode>('source');
  const [sourceView, setSourceView] = useState<SourceView>('preview');
  // Lifted out of the editor so Preview renders unsaved edits from the same source of truth.
  const [draft, setDraft] = useState('');
  const [copied, setCopied] = useState(false);

  const { data, isLoading, isError, isText, preview } = useArtifactContent({
    artifactId: artifact.id,
    version: selectedVersion,
  });

  const { data: folders } = useGetArtifactFolders({ variables: artifact.projectId });
  const { mutate: updateArtifact, isPending: isMoving } = useUpdateArtifact();

  const { mutate: saveVersion, isPending: isSaving } = useSaveArtifactVersion({
    onSuccess: (_, { content }) => {
      setSelectedVersion(undefined);
      setDraft(content);
      setSourceView('preview');
      toast.success('Saved a new version.');
    },
    onError: toastError,
  });

  // Adopt the loaded version's text; switching version or saving replaces the draft.
  useEffect(() => {
    setDraft(data?.content ?? '');
  }, [data?.content, data?.version]);

  const displayType = displayArtifactType(artifact);
  const isEditable = isEditableArtifact(artifact) || Boolean(data && isText);
  const latestVersion = data?.versions[0]?.version ?? data?.version ?? 1;
  const nextVersion = latestVersion + 1;
  const dirty = draft !== (data?.content ?? '');

  const moveToFolder = (folderId: string | null) => {
    if (folderId === artifact.folderId) return;
    updateArtifact({ id: artifact.id, input: { folderId } }, { onError: toastError });
  };

  const copy = async () => {
    if (!data?.content) return;
    await navigator.clipboard.writeText(data.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const download = async () => {
    try {
      const { url } = await getArtifactDownloadUrl({
        id: artifact.id,
        version: data?.version,
      });
      const link = document.createElement('a');
      link.href = url;
      link.rel = 'noreferrer';
      link.click();
    } catch (error) {
      toastError(error);
    }
  };

  const save = () => {
    if (!dirty || !draft.trim()) return;
    saveVersion({ id: artifact.id, content: draft });
  };

  const previewBody = (
    <ArtifactPreviewBody
      name={artifact.name}
      data={data}
      isText={isText}
      preview={preview}
      isLoading={isLoading}
      isError={isError}
      contentOverride={isEditable && dirty ? draft : undefined}
      empty={
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <ArtifactTypeIcon type={displayType} className="size-6" />
        </div>
      }
    />
  );

  return (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-card border border-border bg-card">
      <ArtifactStudioHeader
        artifact={artifact}
        data={data}
        displayType={displayType}
        folders={folders}
        isMoving={isMoving}
        copied={copied}
        onSelectVersion={setSelectedVersion}
        onMoveToFolder={moveToFolder}
        onCopy={copy}
        onDownload={download}
      />

      {isEditable && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
          <div className="flex items-center gap-0.5 rounded-pill border border-border bg-surface-secondary p-1">
            {SOURCE_OPTIONS.map(({ value, label, icon: Icon }) => {
              const active = mode === 'source' && sourceView === value;

              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setMode('source');
                    setSourceView(value);
                  }}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-xs font-semibold transition-colors',
                    active
                      ? 'bg-action text-action-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-pressed={mode === 'refine'}
            onClick={() => setMode('refine')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-xs font-semibold transition-colors',
              mode === 'refine'
                ? 'bg-action text-action-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            AI Refine
          </button>
        </div>
      )}

      {mode === 'refine' ? (
        <ArtifactStudioRefine
          artifactId={artifact.id}
          artifactName={artifact.name}
          version={data?.version}
          versions={data?.versions ?? []}
          nextVersion={nextVersion}
          canRun={Boolean(data) && isText}
          onApplied={() => {
            setSelectedVersion(undefined);
            setMode('source');
            setSourceView('preview');
            toast.success('Applied refinement.');
          }}
        />
      ) : (
        <>
          {isEditable && sourceView === 'edit' ? (
            <ArtifactStudioEditor
              value={draft}
              onChange={setDraft}
              isLoading={isLoading}
              isError={isError}
            />
          ) : (
            previewBody
          )}

          {isEditable && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5">
              <span className="text-[11px] font-medium text-muted-foreground">
                {dirty ? 'Unsaved changes' : 'No changes'}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDraft(data?.content ?? '')}
                  disabled={!dirty || isSaving}
                >
                  Discard
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={save}
                  isLoading={isSaving}
                  disabled={!dirty || !draft.trim()}
                >
                  Save as v{nextVersion}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
