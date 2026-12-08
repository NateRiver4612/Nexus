import { Columns2, Square, type LucideIcon } from 'lucide-react';

import type { ArtifactViewMode } from '@/hooks/useArtifactViewMode';
import { cn } from '@/lib/utils';

const VIEW_MODES: { value: ArtifactViewMode; label: string; icon: LucideIcon }[] = [
  { value: 'split', label: 'Split view', icon: Columns2 },
  { value: 'replace', label: 'Replace view', icon: Square },
];

type TaskArtifactViewToggleProps = {
  visible: boolean;
  value: ArtifactViewMode;
  onChange: (mode: ArtifactViewMode) => void;
};

export const TaskArtifactViewToggle = ({
  visible,
  value,
  onChange,
}: TaskArtifactViewToggleProps) => {
  if (!visible) return null;

  return (
    <div
      role="group"
      aria-label="Artifact panel layout"
      className="flex shrink-0 items-center gap-0.5 rounded-pill border border-border bg-surface-secondary p-1"
    >
      {VIEW_MODES.map(({ value: mode, label, icon: Icon }) => {
        const active = value === mode;

        return (
          <button
            key={mode}
            type="button"
            aria-pressed={active}
            aria-label={label}
            title={label}
            onClick={() => onChange(mode)}
            className={cn(
              'inline-flex items-center justify-center rounded-pill p-1.5 transition-colors',
              active
                ? 'bg-action text-action-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
};
