import { useState } from "react";
import type { Character } from "../core/character";
import { asCopy, type ParsedImport } from "../core/exchange";
import { Button } from "./kit";
import { t, tn } from "@/i18n";

interface Props {
  parsed: ParsedImport;
  existingIds: Set<string>;
  onConfirm: (characters: Character[]) => void;
  onCancel: () => void;
}

/** Review step before an import: what's in the file, which packs are missing, replace or keep both. */
export function ImportReview({ parsed, existingIds, onConfirm, onCancel }: Props) {
  const [replace, setReplace] = useState<Record<string, boolean>>({});
  const conflicts = parsed.characters.filter((c) => existingIds.has(c.id));

  return (
    <section className="rounded-md border border-indigo/50 bg-indigo-wash p-4">
      <p className="text-sm text-ink-soft">{t("Review before importing")}</p>
      <h3 className="font-serif text-2xl font-bold">{parsed.characters.length === 1 ? parsed.characters[0].name : tn(parsed.characters.length, "{n} character", "{n} characters")}</h3>
      {parsed.characters.length > 1 && (
        <ul className="mt-1 list-disc pl-5">
          {parsed.characters.map((c) => (
            <li key={c.id}>{c.name}</li>
          ))}
        </ul>
      )}
      {parsed.missingPacks.length > 0 && (
        <div className="mt-3 rounded-md border border-gold/60 bg-gold-wash p-3 text-sm">
          <p className="font-medium">{t("Some packs this file uses aren't installed. Their content shows as missing until you add them in Packs:")}</p>
          <ul className="mt-1 list-disc pl-5">
            {parsed.missingPacks.map((p) => (
              <li key={p.id}>
                {p.name} {p.version !== "0.0.0" && t("version {version}", { version: p.version })}
                {p.private && <span className="text-ink-soft"> {t("(a private pack made from your own files: make it again from those files)")}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {parsed.olderPacks.length > 0 && (
        <p className="mt-2 text-sm">
          {t("You have older versions of some packs than the file used: {packs}. Update them in Packs if something looks wrong.", {
            packs: parsed.olderPacks.map((p) => t("{id} {installed} (file used {needed})", { id: p.id, installed: p.installed, needed: p.needed })).join(", "),
          })}
        </p>
      )}
      {parsed.skipped.length > 0 && <p className="mt-2 text-sm text-madder">{t("Couldn't read: {list}.", { list: parsed.skipped.join(", ") })}</p>}
      {parsed.newer.length > 0 && <p className="mt-2 text-sm text-madder">{t("Saved by a newer version of Weaver, so left out until you update: {list}", { list: parsed.newer.join(", ") })}</p>}
      {conflicts.length > 0 && (
        <fieldset className="mt-3 flex flex-col gap-2">
          <legend className="text-sm font-medium">{t("Characters you already have")}</legend>
          {conflicts.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="font-medium">{c.name}</span>
              <label className="flex items-center gap-1.5">
                <input type="radio" className="" checked={!!replace[c.id]} onChange={() => setReplace({ ...replace, [c.id]: true })} /> {t("Replace it with the file's version")}
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" className="" checked={!replace[c.id]} onChange={() => setReplace({ ...replace, [c.id]: false })} /> {t("Keep both")}
              </label>
            </div>
          ))}
        </fieldset>
      )}
      <div className="mt-4 flex gap-2">
        <Button variant="primary" onClick={() => onConfirm(parsed.characters.map((c) => (existingIds.has(c.id) && !replace[c.id] ? asCopy(c) : c)))}>
          {parsed.characters.length === 1 ? t("Import character") : t("Import characters")}
        </Button>
        <Button onClick={onCancel}>{t("Cancel")}</Button>
      </div>
    </section>
  );
}
