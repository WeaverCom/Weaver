import { useEffect } from "react";

/** Prints what a `.classic-sheet` holds (index.css hides the rest of the page), once, then calls `onDone`. */
export function usePrintOnce(onDone: () => void, delay = 80) {
  useEffect(() => {
    document.body.classList.add("printing-classic");
    const done = () => {
      document.body.classList.remove("printing-classic");
      onDone();
    };
    window.addEventListener("afterprint", done, { once: true });
    const id = window.setTimeout(() => window.print(), delay);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("afterprint", done);
      document.body.classList.remove("printing-classic");
    };
  }, [onDone, delay]);
}
