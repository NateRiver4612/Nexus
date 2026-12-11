'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { ArtifactVersionType } from '@nexus/types';
import { Columns2, Eye, PencilLine, Sparkles } from 'lucide-react';

import { FilePreview } from '@/components/FilePreview';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useApplyArtifactRefinement,
  useArtifactVersionContent,
  useDiscardArtifactRefinement,
  useGetArtifactRefinement,
  useRefineArtifact,
} from '@/hooks/useArtifacts';
import { toastError } from '@/lib/toast';
import { cn, isTextPreviewMime } from '@/lib/utils';

type CompareTab = 'proposal' | number;
type ProposalView = 'preview' | 'edit';

const PROPOSAL_VIEWS: { value: ProposalView; label: string; icon: typeof Eye }[] = [
  { value: 'preview', label: 'Preview', icon: Eye },
  { value: 'edit', label: 'Edit', icon: PencilLine },
];

const ComparePanel = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="rounded-control border border-border p-3">
    <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
      {label}
    </p>
    <div className="max-h-[50vh] overflow-y-auto">{children}</div>
  </div>
);

type ArtifactStudioRefineProps = {
  artifactId: string;
  artifactName: string;
  /** The version currently loaded in the pane. */
  version: number | undefined;
  versions: ArtifactVersionType[];
  nextVersion: number;
  canRun: boolean;
  onApplied: () => void;
};

/**
 * AI Refine: the proposal is stored server-side, so it survives tab switches, file changes,
 * and reloads until it is applied or discarded. Tabs compare it with any previous version;
 * the side-by-side layout is opt-in at the 2xl breakpoint only.
 */
export const ArtifactStudioRefine = ({
  artifactId,
  artifactName,
  version,
  versions,
  nextVersion,
  canRun,
  onApplied,
}: ArtifactStudioRefineProps) => {
  const { data: refinement, isLoading: isRefinementLoading } = useGetArtifactRefinement({
    variables: artifactId,
  });
  const [instruction, setInstruction] = useState('');
  const [compareTab, setCompareTab] = useState<CompareTab>('proposal');
  const [compareOn, setCompareOn] = useState(false);
  const [proposalView, setProposalView] = useState<ProposalView>('preview');
  const [proposalDraft, setProposalDraft] = useState('');

  // Restore the instruction that produced the stored proposal (including after a reload).
  useEffect(() => {
    setInstruction(refinement?.instruction ?? '');
  }, [refinement?.id, refinement?.instruction]);

  // Adopt the stored proposal text; a new refine replaces it. Edits live here until Apply.
  useEffect(() => {
    setProposalDraft(refinement?.content ?? '');
  }, [refinement?.id, refinement?.content]);

  const { mutate: refine, isPending: isRefining } = useRefineArtifact({ onError: toastError });

  const { mutate: applyRefinement, isPending: isApplying } = useApplyArtifactRefinement({
    onSuccess: () => {
      setCompareTab('proposal');
      setProposalView('preview');
      onApplied();
    },
    onError: toastError,
  });

  const { mutate: discardRefinement, isPending: isDiscarding } = useDiscardArtifactRefinement({
    onSuccess: () => {
      setCompareTab('proposal');
      setProposalView('preview');
    },
    onError: toastError,
  });

  const hasProposal = Boolean(refinement);

  // In compare mode the left pane is the selected version, or the current one on the proposal tab.
  const versionToShow = compareTab === 'proposal' ? (compareOn ? version : undefined) : compareTab;
  const {
    data: compareData,
    isLoading: isCompareLoading,
    isError: isCompareError,
  } = useArtifactVersionContent({
    id: artifactId,
    version: versionToShow,
    enabled: versionToShow !== undefined,
  });

  const runRefine = () => {
    if (!canRun || !instruction.trim()) return;
    refine({ id: artifactId, instruction, version });
  };

  const applyDraft = () => {
    if (!refinement) return;
    const edited = proposalDraft !== refinement.content ? proposalDraft : undefined;
    applyRefinement({ id: artifactId, content: edited });
  };

  const renderProposal = () => {
    if (!refinement) return null;
    return <FilePreview name={artifactName} mimeType={refinement.mimeType} text={proposalDraft} />;
  };

  const renderProposalEditor = () => {
    if (!refinement) return null;
    return (
      <textarea
        value={proposalDraft}
        onChange={(event) => setProposalDraft(event.target.value)}
        spellCheck={false}
        aria-label="Edit proposed version"
        className="min-h-[18rem] w-full resize-none rounded-control border border-border bg-surface-secondary p-3 font-mono text-xs leading-relaxed text-foreground focus-visible:border-focus-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/20"
      />
    );
  };

  const renderVersion = () => {
    if (versionToShow === undefined) {
      return <p className="text-sm text-muted-foreground">Select a version to compare.</p>;
    }
    if (isCompareLoading) return <Skeleton className="h-48 w-full" />;
    if (isCompareError || !compareData) {
      return <p className="text-sm text-error">Could not load this version.</p>;
    }
    if (!isTextPreviewMime(compareData.mimeType)) {
      return <p className="text-sm text-muted-foreground">This version is not editable text.</p>;
    }
    return (
      <FilePreview name={artifactName} mimeType={compareData.mimeType} text={compareData.content} />
    );
  };

  const showProposalEditor = compareTab === 'proposal' && proposalView === 'edit' && !compareOn;
  const activeContent =
    compareTab === 'proposal'
      ? showProposalEditor
        ? renderProposalEditor()
        : renderProposal()
      : renderVersion();

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
      <div className="rounded-item border border-border bg-surface-secondary p-3">
        <label
          htmlFor="artifact-refine-instruction"
          className="text-xs font-semibold text-foreground"
        >
          Instruction
        </label>
        <textarea
          id="artifact-refine-instruction"
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
          rows={3}
          placeholder="e.g. Tighten the wording and add a short summary at the top."
          className="mt-2 w-full resize-none rounded-control border border-border bg-surface p-2.5 text-sm text-foreground placeholder:text-placeholder focus-visible:border-focus-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/20"
        />
        <div className="mt-3 flex justify-end">
          <Button
            type="button"
            size="sm"
            onClick={runRefine}
            isLoading={isRefining}
            disabled={!instruction.trim() || !canRun}
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            Refine
          </Button>
        </div>
      </div>

      {isRefinementLoading ? (
        <Skeleton className="h-48 w-full rounded-item" />
      ) : hasProposal ? (
        <div className="rounded-item border border-border bg-surface p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                aria-pressed={compareTab === 'proposal'}
                onClick={() => setCompareTab('proposal')}
                className={cn(
                  'rounded-pill px-2.5 py-1 text-[11px] font-semibold transition-colors',
                  compareTab === 'proposal'
                    ? 'bg-action text-action-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                Proposed v{nextVersion}
              </button>
              {versions.map((item) => (
                <button
                  key={item.version}
                  type="button"
                  aria-pressed={compareTab === item.version}
                  onClick={() => setCompareTab(item.version)}
                  className={cn(
                    'rounded-pill px-2.5 py-1 text-[11px] font-semibold transition-colors',
                    compareTab === item.version
                      ? 'bg-action text-action-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  v{item.version}
                  {item.version === version ? ' (current)' : ''}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {compareTab === 'proposal' && !compareOn && (
                <div className="flex items-center gap-0.5 rounded-pill border border-border bg-surface-secondary p-1">
                  {PROPOSAL_VIEWS.map(({ value, label, icon: Icon }) => {
                    const active = proposalView === value;

                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setProposalView(value)}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-pill px-2 py-1 text-[11px] font-semibold transition-colors',
                          active
                            ? 'bg-action text-action-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        <Icon className="size-3" aria-hidden="true" />
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                aria-pressed={compareOn}
                onClick={() => setCompareOn((previous) => !previous)}
                className={cn(
                  'hidden items-center gap-1.5 rounded-pill border px-2.5 py-1 text-[11px] font-semibold transition-colors 2xl:inline-flex',
                  compareOn
                    ? 'border-action bg-action text-action-foreground'
                    : 'border-border bg-surface text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Columns2 className="size-3.5" aria-hidden="true" />
                Compare
              </button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => discardRefinement(artifactId)}
                isLoading={isDiscarding}
              >
                Discard
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={applyDraft}
                isLoading={isApplying}
                disabled={!proposalDraft.trim()}
              >
                Apply as v{nextVersion}
              </Button>
            </div>
          </div>

          {compareOn && hasProposal ? (
            <>
              <div className="hidden gap-3 2xl:grid 2xl:grid-cols-2">
                <ComparePanel
                  label={
                    compareTab === 'proposal' ? `v${version ?? ''} (current)` : `v${compareTab}`
                  }
                >
                  {renderVersion()}
                </ComparePanel>
                <ComparePanel label={`Proposed v${nextVersion}`}>{renderProposal()}</ComparePanel>
              </div>
              <div className="2xl:hidden">{activeContent}</div>
            </>
          ) : (
            <div>{activeContent}</div>
          )}
        </div>
      ) : null}
    </div>
  );
};
