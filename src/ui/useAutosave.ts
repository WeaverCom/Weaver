import { useCallback, useEffect, useRef } from "react";

/**
 * Saves `value` a moment after it stops changing (and right away when the editor closes), so nothing
 * typed in the Workshop is lost. `save` is read at the moment it runs, so it always sees the latest pack.
 */
export function useAutosave<T>(value: T, save: (v: T) => void, enabled: boolean, delay = 500) {
  const latest = useRef({ value, save, enabled });
  latest.current = { value, save, enabled };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    if (latest.current.enabled) latest.current.save(latest.current.value);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the value changes; what to save is read from the ref
  useEffect(() => {
    if (!enabled) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      if (latest.current.enabled) latest.current.save(latest.current.value);
    }, delay);
  }, [value, enabled]);
  useEffect(() => flush, [flush]);
  return flush;
}
