import { useEffect, useState } from "react";

/** True while the CSS media query matches ("(min-width: 64rem)"), updating as the window changes. */
export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setMatches(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return matches;
}

/** Room for a narrow panel beside the content: tablets and computers (Tailwind's md). */
export const useBeside = () => useMedia("(min-width: 48rem)");

/** The layout breakpoint where lists get a side panel (Tailwind's lg). */
export const useWide = () => useMedia("(min-width: 64rem)");
