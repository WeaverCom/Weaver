/**
 * Changelog fragments: each pull request adds its own small file to `changelog.d/` instead of editing
 * CHANGELOG.md, so two open pull requests never change the same lines. `npm run changelog` moves them into
 * the "Unreleased" section when a release is prepared.
 *
 * A fragment is named `<section>-<anything>.md` (section: added, changed, deprecated, removed, fixed,
 * security) and holds one or more "- " entries, written as they should read in the changelog.
 */
export const SECTIONS = ["added", "changed", "deprecated", "removed", "fixed", "security"] as const;
export type Section = (typeof SECTIONS)[number];
const TITLE: Record<Section, string> = { added: "Added", changed: "Changed", deprecated: "Deprecated", removed: "Removed", fixed: "Fixed", security: "Security" };

/** The section a fragment's file name says, or an error explaining the name it needs. */
export function sectionOf(file: string): Section {
  const s = file.split("-")[0] as Section;
  if (!SECTIONS.includes(s) || !file.endsWith(".md") || !file.includes("-")) throw new Error(`changelog.d/${file}: name it <section>-<anything>.md, with section one of ${SECTIONS.join(", ")}.`);
  return s;
}

/** Checks a fragment's text: it holds entries ("- ..."), and nothing else but their continuation lines. */
export function checkFragment(file: string, text: string): string {
  const body = text.trim();
  if (!body.startsWith("- ")) throw new Error(`changelog.d/${file}: write one or more entries, each starting with "- ".`);
  if (/^#/m.test(body)) throw new Error(`changelog.d/${file}: no headings; the file name gives the section.`);
  return body;
}

/**
 * CHANGELOG.md with the fragments added under "## [Unreleased]", each at the end of its section. Sections
 * already there keep their order; missing ones are added after them, in Keep a Changelog's order.
 */
export function applyFragments(changelog: string, fragments: { file: string; text: string }[]): string {
  if (!fragments.length) return changelog;
  const lines = changelog.split("\n");
  const start = lines.findIndex((l) => l.trim() === "## [Unreleased]");
  if (start < 0) throw new Error('CHANGELOG.md has no "## [Unreleased]" section.');
  let end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  if (end < 0) end = lines.length;
  // The Unreleased section as sections of entry lines, in the order Keep a Changelog uses.
  const bySection = new Map<Section, string[]>();
  let current: Section | undefined;
  for (const l of lines.slice(start + 1, end)) {
    const h = /^### (.+)$/.exec(l);
    if (h) {
      current = SECTIONS.find((s) => TITLE[s] === h[1].trim());
      if (!current) throw new Error(`CHANGELOG.md: unknown section "${h[1]}" under Unreleased.`);
      bySection.set(current, bySection.get(current) ?? []);
    } else if (current && l.trim()) bySection.get(current)!.push(l);
  }
  for (const f of [...fragments].sort((a, b) => a.file.localeCompare(b.file))) {
    const s = sectionOf(f.file);
    bySection.set(s, [...(bySection.get(s) ?? []), ...checkFragment(f.file, f.text).split("\n")]);
  }
  const order = [...bySection.keys()];
  const body = [...order, ...SECTIONS.filter((s) => !order.includes(s))].filter((s) => bySection.get(s)?.length).flatMap((s) => [`### ${TITLE[s]}`, ...bySection.get(s)!, ""]);
  return [...lines.slice(0, start + 1), "", ...body, ...lines.slice(end)].join("\n");
}
