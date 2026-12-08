'use client';

import { useEffect, useState } from 'react';

/**
 * Returns `value` only after it has stopped changing for `delay` ms.
 *
 * Pair it with search inputs that drive expensive work — a network query or a
 * large in-memory filter — so that work runs once typing settles instead of on
 * every keystroke. Keep binding the input to the raw value; use the debounced
 * value only where the costly computation happens.
 */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timeout);
  }, [value, delay]);

  return debounced;
}
