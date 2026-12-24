'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

// useLayoutEffect warns during SSR; measuring only matters on the client.
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

type AnimatedHeightProps = {
  children: ReactNode;
  /** Carries the height cap (`max-h-*`), border, and visual styles for the scroll container. */
  className?: string;
  /** Layout and padding for the inner content wrapper. */
  contentClassName?: string;
};

/**
 * Animates height when its content changes (e.g. a search list growing from an empty
 * state to results). The inner `flow-root` contains child margins so `scrollHeight` is
 * the true height; `className` supplies the cap for long content, which then scrolls.
 */
export const AnimatedHeight = ({ children, className, contentClassName }: AnimatedHeightProps) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();

  useIsomorphicLayoutEffect(() => {
    const outer = outerRef.current;
    const content = contentRef.current;
    if (!outer || !content) return;

    const update = () => {
      const style = getComputedStyle(outer);
      // Outer padding/border are part of the box `height` controls, but not `scrollHeight`.
      const verticalChrome =
        Number.parseFloat(style.borderTopWidth) +
        Number.parseFloat(style.borderBottomWidth) +
        Number.parseFloat(style.paddingTop) +
        Number.parseFloat(style.paddingBottom);
      // Clamp to the element's own max-height so the transition animates between the
      // visible heights, not from a huge content height that is clipped anyway.
      const maxHeight = Number.parseFloat(style.maxHeight);
      const next = content.scrollHeight + verticalChrome;
      setHeight(Number.isFinite(maxHeight) ? Math.min(next, maxHeight) : next);
    };

    update();

    const observer = new ResizeObserver(update);
    observer.observe(content);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <div
      ref={outerRef}
      className={cn(
        'overflow-y-auto transition-[height] duration-200 ease-out [scrollbar-gutter:stable] motion-reduce:transition-none',
        className,
      )}
      style={height === undefined ? undefined : { height }}
    >
      <div ref={contentRef} className={cn('flow-root', contentClassName)}>
        {children}
      </div>
    </div>
  );
};
