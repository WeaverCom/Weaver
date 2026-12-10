// Shared overlay helpers for the core build scripts.
// biome-ignore lint/suspicious/noExplicitAny: shapes of outside files, checked field by field
type Raw = Record<string, any>;

/**
 * Per-level use tables from scripts/srd-overlay.json ("classResourceTables"), for uses that scale in
 * ways the rules text doesn't state in one sentence. They replace any same-named resource on the class
 * and the text-derived limit on the same-named feature.
 */
export function applyResourceTables(content: Raw[], overlay: Raw, ruleset: string) {
  const tables: Record<string, Raw[]> = overlay.classResourceTables?.[ruleset] ?? {};
  for (const e of content) {
    if (e.kind !== "class" || !tables[e.id]) continue;
    const names = new Set(tables[e.id].map((r) => r.name));
    e.resources = [...(e.resources ?? []).filter((r: Raw) => !names.has(r.name)), ...tables[e.id]];
    for (const f of e.features ?? []) if (f.resource && names.has(f.name)) delete f.resource;
  }
}
