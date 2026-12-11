'use client';

import { Skeleton } from '@/components/ui/skeleton';

type ArtifactStudioEditorProps = {
  /** The live draft; the same value the Preview sub-view renders. */
  value: string;
  onChange: (value: string) => void;
  isLoading: boolean;
  isError: boolean;
};

/** Raw source editor for a text artifact. Owned by the pane so Preview can show the draft. */
export const ArtifactStudioEditor = ({
  value,
  onChange,
  isLoading,
  isError,
}: ArtifactStudioEditorProps) => {
  if (isLoading) {
    return (
      <div className="min-h-0 flex-1 p-4">
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError) {
    return <p className="p-4 text-sm text-error">This artifact could not be loaded. Try again.</p>;
  }

  return (
    <textarea
      value={value}
      onChange={(event) => onChange(event.target.value)}
      spellCheck={false}
      aria-label="Edit artifact source"
      className="min-h-0 flex-1 resize-none border-0 bg-surface-secondary p-4 font-mono text-xs leading-relaxed text-foreground focus-visible:outline-none"
    />
  );
};
