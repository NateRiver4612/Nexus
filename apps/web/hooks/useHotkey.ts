'use client';

import { useEffect, useRef } from 'react';

type HotkeyOptions = {
  /** Fire even when focus sits in an input, textarea, select, or contenteditable. */
  allowInInputs?: boolean;
};

const isEditableTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
};

/**
 * Binds one document-level hotkey. `mod` matches ⌘ on Apple platforms and Ctrl elsewhere,
 * so `mod+k` / `mod+shift+k` work on macOS and Windows/Linux alike.
 */
export function useHotkey(
  combo: string,
  handler: () => void,
  { allowInInputs = true }: HotkeyOptions = {},
) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const parts = combo.toLowerCase().split('+');
    const key = parts.find((part) => !['mod', 'shift', 'alt'].includes(part));
    const needsMod = parts.includes('mod');
    const needsShift = parts.includes('shift');
    const needsAlt = parts.includes('alt');

    if (!key) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (needsMod !== (event.metaKey || event.ctrlKey)) return;
      if (needsShift !== event.shiftKey) return;
      if (needsAlt !== event.altKey) return;
      if (event.key.toLowerCase() !== key) return;
      if (!allowInInputs && isEditableTarget(event.target)) return;

      event.preventDefault();
      handlerRef.current();
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [combo, allowInInputs]);
}
