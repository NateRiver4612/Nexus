import { useEffect, useState } from 'react';

import { useMediaQuery } from './useMediaQuery';

export type ArtifactViewMode = 'split' | 'replace';

const VIEW_MODE_KEY = 'task-artifact-view';

/**
 * Split needs room for both panes; below the 2xl breakpoint the artifact always replaces
 * the chat, with no toggle to switch.
 */
export function useArtifactViewMode() {
  const is2xl = useMediaQuery('(min-width: 1536px)');
  const [viewMode, setViewMode] = useState<ArtifactViewMode>('split');

  // Read the saved preference after mount so SSR and the first client render agree.
  useEffect(() => {
    const stored = window.localStorage.getItem(VIEW_MODE_KEY);
    if (stored === 'split' || stored === 'replace') setViewMode(stored);
  }, []);

  const chooseMode = (mode: ArtifactViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_MODE_KEY, mode);
    } catch {
      // Storage unavailable — the choice still holds for this session.
    }
  };

  const effectiveMode: ArtifactViewMode = is2xl ? viewMode : 'replace';

  return { is2xl, viewMode, chooseMode, effectiveMode };
}
