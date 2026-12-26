/** The notices that travel with this copy of Weaver: its third-party material and every library, font and style in it. */
const HEADING = "# Third-party notices";

/** Undefined where the build left none (a development server). */
export async function licensesText(): Promise<string | undefined> {
  // The portable version is a single file: the notices are a comment at the end of the page.
  for (const n of document.childNodes) if (n.nodeType === Node.COMMENT_NODE && n.nodeValue?.includes(HEADING)) return n.nodeValue.trim();
  const text = await fetch("licenses.md")
    .then((r) => (r.ok ? r.text() : ""))
    .catch(() => "");
  return text.startsWith(HEADING) ? text : undefined;
}
