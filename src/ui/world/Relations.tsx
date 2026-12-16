/**
 * Links between entries ("works for", "allied with"): the GM writes them on the entry they start from;
 * both ends list them.
 */
import { useState } from "react";
import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import { incoming, newId, type LoreEntry, type Relation } from "../../core/lore";
import { Button, cx, inputClass, SelectBox } from "../kit";
import { RevealControl, type RevealOptions } from "./RevealControl";
import { t } from "@/i18n";

/** Suggested words for a relation; the GM can type anything. */
export const suggestions = () => [t("ally of"), t("enemy of"), t("works for"), t("member of"), t("family of"), t("rival of"), t("owes"), t("loves"), t("knows")];

/** Relations from and to an entry, each opening the other entry. */
export function RelationsList({ entry, entries, onOpen }: { entry: LoreEntry; entries: LoreEntry[]; onOpen: (id: string) => void }) {
  const out = entry.links.map((l) => ({ link: l, other: entries.find((e) => e.id === l.to) })).filter((x) => x.other);
  const into = incoming(entries, entry.id);
  if (!out.length && !into.length) return null;
  const row = (key: string, dir: "out" | "in", label: string, other: LoreEntry) => (
    <li key={key}>
      <button type="button" onClick={() => onOpen(other.id)} className="inline-flex items-center gap-1.5 rounded-md px-1 text-left hover:bg-sunken">
        {dir === "out" ? (
          <>
            <ArrowRight className="size-3.5 text-ink-soft" />
            <span className="text-ink-soft">{label || t("related to")}</span>
            <span className="font-medium text-indigo">{other.name}</span>
          </>
        ) : (
          <>
            <ArrowLeft className="size-3.5 text-ink-soft" />
            <span className="font-medium text-indigo">{other.name}</span>
            <span className="text-ink-soft">{label || t("related to")}</span>
          </>
        )}
      </button>
    </li>
  );
  return (
    <section className="flex flex-col gap-1">
      <h5 className="font-serif text-sm font-bold text-ink-soft">{t("Relations")}</h5>
      <ul className="flex flex-col gap-0.5 text-sm">
        {out.map((x) => row(x.link.id, "out", x.link.label, x.other!))}
        {into.map((x) => row(`in-${x.link.id}`, "in", x.link.label, x.from))}
      </ul>
    </section>
  );
}

/** The GM's editor: this entry's own relations, plus the ones other entries point at it (read only here). */
export function RelationsEditor({
  entry,
  entries,
  opts,
  onChange,
  onOpen,
}: {
  entry: LoreEntry;
  entries: LoreEntry[];
  opts: RevealOptions;
  onChange: (links: Relation[]) => void;
  onOpen: (id: string) => void;
}) {
  const [to, setTo] = useState("");
  const [label, setLabel] = useState("");
  const others = entries.filter((e) => e.id !== entry.id);
  const into = incoming(entries, entry.id);
  const add = () => {
    if (!to) return;
    onChange([...entry.links, { id: newId(), to, label: label.trim(), reveal: { mode: "inherit" } }]);
    setTo("");
    setLabel("");
  };
  const listId = `relation-words-${entry.id}`;
  return (
    <section className="flex flex-col gap-2">
      <h5 className="text-sm font-semibold">{t("Relations")}</h5>
      <datalist id={listId}>
        {suggestions().map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      {entry.links.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {entry.links.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2">
              <input
                list={listId}
                className={cx(inputClass, "h-8 w-36 text-sm")}
                aria-label={t("Relation")}
                value={l.label}
                onChange={(e) => onChange(entry.links.map((x) => (x.id === l.id ? { ...x, label: e.target.value } : x)))}
              />
              <SelectBox
                className="w-auto min-w-[9rem]"
                size="sm"
                aria-label={t("Related entry")}
                value={l.to}
                onValueChange={(v) => onChange(entry.links.map((x) => (x.id === l.id ? { ...x, to: v } : x)))}
                options={others.map((e) => ({ value: e.id, label: e.name || t("Untitled") }))}
              />
              <RevealControl compact inherit value={l.reveal} onChange={(reveal) => onChange(entry.links.map((x) => (x.id === l.id ? { ...x, reveal } : x)))} opts={opts} />
              <button
                type="button"
                aria-label={t("Remove relation")}
                onClick={() => onChange(entry.links.filter((x) => x.id !== l.id))}
                className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input
          list={listId}
          className={cx(inputClass, "h-8 w-36 text-sm")}
          aria-label={t("New relation")}
          placeholder={t("ally of…")}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <SelectBox
          className="w-auto min-w-[9rem]"
          size="sm"
          aria-label={t("Related entry")}
          placeholder={t("Entry…")}
          value={to}
          onValueChange={setTo}
          options={others.map((e) => ({ value: e.id, label: e.name || t("Untitled") }))}
        />
        <Button size="sm" disabled={!to} onClick={add}>
          <Plus /> {t("Relate")}
        </Button>
      </div>
      {into.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-sm">
          {into.map(({ from, link }) => (
            <li key={link.id}>
              <button type="button" onClick={() => onOpen(from.id)} className="inline-flex items-center gap-1.5 rounded-md px-1 text-left hover:bg-sunken">
                <ArrowLeft className="size-3.5 text-ink-soft" />
                <span className="font-medium text-indigo">{from.name}</span>
                <span className="text-ink-soft">{link.label || t("related to")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
