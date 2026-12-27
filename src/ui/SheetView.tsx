import { Lock } from "lucide-react";
import { MentionText } from "./mentions";
import { useState, type ReactNode } from "react";
import { ClassicSheet } from "./ClassicSheet";
import { PrintFrame } from "./PrintFrame";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { untrainedText } from "../core/proficiencies";
import { deriveSheet, type SheetModel } from "../core/sheet";
import { Button, cx, Disclosure, fmtMod, RulesText, spellLevelName, Stat } from "./kit";
import { Portrait } from "./Portrait";
import { msg, t } from "@/i18n";
import { txPart } from "@/i18n/content";

interface Props {
  character: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
}

const fmt = fmtMod;

/**
 * Sheet sections. Each one only reads the derived SheetModel, so adding a section never touches
 * rules code, and every section works for any pack's content.
 */
export interface SheetSection {
  id: string;
  title: string;
  render: (m: SheetModel, options: SheetOptions) => ReactNode;
  /** Hide when there's nothing to show (e.g. no spellcasting). */
  isEmpty?: (m: SheetModel) => boolean;
}

/** How this character's sheet prints. */
export interface SheetOptions {
  featureText: Character["sheet"]["featureText"];
}

/** Small "label: value" rows used by several sections. */
function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ink-soft">{k}</dt>
          <dd className="min-w-0 whitespace-pre-line">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export const SHEET_SECTIONS: SheetSection[] = [
  {
    id: "abilities",
    title: msg("Abilities & saving throws"),
    render: (m) => (
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 print:grid-cols-6">
        {m.abilities.map((a) => (
          <div key={a.ability} className="flex flex-col items-center rounded-md border border-line bg-surface px-2 pt-1.5 pb-2 text-center">
            <span className="font-serif text-[0.95rem] font-bold text-ink-soft max-sm:text-[min(0.95rem,3.6vw)]">{a.name}</span>
            <span className="mt-1 font-serif text-4xl leading-none font-bold">{fmt(a.modifier)}</span>
            <span className="mt-1 rounded-full border border-line px-2 text-sm leading-snug tabular-nums">{a.score}</span>
            <span className={cx("mt-1.5 w-full border-t border-line pt-1 text-sm", a.saveProficient ? "font-bold text-indigo" : "text-ink-soft")}>
              {t("save {mod}", { mod: fmt(a.save) })}
              {a.saveProficient && <span className="sr-only"> {t("(proficient)")}</span>}
            </span>
          </div>
        ))}
      </div>
    ),
  },
  {
    id: "combat",
    title: msg("Combat"),
    render: (m) => (
      <>
        {untrainedText(m.combat.untrained) && <p className="mb-2 rounded-md border border-gold/60 bg-gold-wash px-3 py-2 text-sm print:hidden">{untrainedText(m.combat.untrained)}</p>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7 print:grid-cols-7 [&>*]:min-w-0">
          <Stat label={t("Armor Class")} value={m.combat.ac} hint={m.combat.acSource} />
          <Stat label={t("Hit points")} value={m.combat.maxHp} />
          <Stat label={t("Initiative")} value={fmt(m.combat.initiative)} />
          <Stat label={t("Speed")} value={t("{n} ft", { n: m.combat.speed })} />
          <Stat label={t("Proficiency bonus")} value={fmt(m.header.proficiencyBonus)} />
          <Stat label={t("Passive Perception")} value={m.combat.passivePerception} />
          <Stat label={t("Hit dice")} value={m.combat.hitDice.join(" + ") || t("None yet")} />
        </div>
      </>
    ),
  },
  {
    id: "attacks",
    title: msg("Attacks"),
    // Phones: three columns, with the notes under each attack's name. Wider: a Notes column, scrolling
    // sideways when the column is narrow; focusable so the keyboard can scroll it too.
    render: (m) => (
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls must be reachable by keyboard (axe scrollable-region-focusable)
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("Attacks")}>
        <table className="w-full text-left sm:min-w-[32rem]">
          <thead className="border-b border-line text-sm text-ink-soft">
            <tr>
              <th className="py-1 pr-3 font-medium">{t("Attack")}</th>
              <th className="py-1 pr-3 font-medium">{t("To hit")}</th>
              <th className="py-1 pr-3 font-medium">{t("Damage")}</th>
              <th className="py-1 font-medium max-sm:hidden">{t("Notes")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {m.attacks.map((a) => (
              <tr key={a.id}>
                <td className="py-1.5 pr-3 align-top font-medium">
                  {a.name}
                  {a.notes.length > 0 && <span className="block text-sm font-normal text-ink-soft sm:hidden">{a.notes.join(", ")}</span>}
                </td>
                <td className="py-1.5 pr-3 align-top">{fmt(a.attackBonus)}</td>
                <td className="py-1.5 pr-3 align-top">{a.damage}</td>
                <td className="py-1.5 align-top text-sm text-ink-soft max-sm:hidden">{a.notes.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ),
  },
  {
    id: "skills",
    title: msg("Skills"),
    render: (m) => (
      <>
        <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          {m.skills.map((s) => (
            <li key={s.skill} className="flex items-baseline gap-2 border-b border-line/60 py-1">
              {/* Filled with a thick border, not a background: printing drops backgrounds, and the dots would print empty. */}
              <span
                aria-hidden
                className={cx("inline-block size-2.5 shrink-0 rounded-full", s.expertise ? "border-[5px] border-gold" : s.proficient ? "border-[5px] border-indigo" : "border border-line")}
              />
              <span className={cx("w-8 text-right", s.proficient && "font-bold")}>{fmt(s.modifier)}</span>
              <span className={cx("flex-1", s.proficient && "font-bold")}>
                {t(s.skill)}
                {s.expertise ? <span className="sr-only"> {t("(expertise)")}</span> : s.proficient ? <span className="sr-only"> {t("(proficient)")}</span> : null}
                {s.disadvantage && (
                  <span title={s.disadvantage} className="text-xs font-normal text-ink-soft">
                    {" "}
                    {t("disadvantage")}
                  </span>
                )}
              </span>
              <span className="text-xs text-ink-soft">{s.ability.toUpperCase()}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex flex-wrap gap-x-4 text-sm text-ink-soft">
          <span>
            <span aria-hidden className="mr-1 inline-block size-2.5 rounded-full border-[5px] border-indigo" />
            {t("Trained")}
          </span>
          <span>
            <span aria-hidden className="mr-1 inline-block size-2.5 rounded-full border-[5px] border-gold" />
            {t("Expertise")}
          </span>
        </p>
      </>
    ),
  },
  {
    id: "spells",
    title: msg("Spellcasting"),
    isEmpty: (m) => m.spellcasting.sources.length === 0 && m.spellcasting.granted.length === 0 && m.spellcasting.choices.length === 0,
    render: (m) => (
      <div className="flex flex-col gap-3">
        <Rows
          rows={[
            [t("Spell slots"), m.spellcasting.slots.slots.map((n, i) => `${spellLevelName(i + 1)}: ${n}`).join(", ") || t("None")],
            ...(m.spellcasting.slots.pact
              ? ([[t("Pact slots"), t("{n} of level {level}, back after a short rest", { n: m.spellcasting.slots.pact.count, level: m.spellcasting.slots.pact.level })]] as [string, ReactNode][])
              : []),
          ]}
        />
        {m.spellcasting.sources.map((s) => (
          <div key={s.ref} className="rounded-md border border-line bg-surface p-3">
            <p className="flex flex-wrap items-baseline gap-x-3">
              <strong className="font-serif text-lg">{s.name}</strong>
              <span className="text-sm text-ink-soft">{t("{ability}, save DC {dc}, spell attack {mod}", { ability: s.ability.toUpperCase(), dc: s.saveDc, mod: fmt(s.attackBonus) })}</span>
            </p>
            {s.cantripNames.length > 0 && (
              <p className="mt-1">
                <span className="text-ink-soft">{t("Cantrips:")}</span> {s.cantripNames.join(", ")}
              </p>
            )}
            {s.preparedNames.length > 0 && (
              <p className="mt-1">
                <span className="text-ink-soft">{t("Prepared:")}</span> {s.preparedNames.join(", ")}
              </p>
            )}
          </div>
        ))}
        {m.spellcasting.granted.length > 0 && (
          <p>
            <span className="text-ink-soft">{t("Always prepared:")}</span> {m.spellcasting.granted.map((g) => `${g.name} (${g.source})`).join(", ")}
          </p>
        )}
        {m.spellcasting.choices.map((ch) => (
          <p key={`${ch.source}-${ch.spellLevel}`}>
            <span className="text-ink-soft">
              {ch.source} ({spellLevelName(ch.spellLevel)}):
            </span>{" "}
            {ch.names.join(", ") || t("not chosen yet")}
          </p>
        ))}
      </div>
    ),
  },
  {
    id: "features",
    title: msg("Features & traits"),
    isEmpty: (m) => m.features.length === 0,
    render: (m, o) => (
      <div className="flex flex-col gap-4 print:gap-2">
        {m.features.map((g) => (
          <div key={g.id}>
            <h4 className="mb-1 font-serif text-lg font-bold">{g.title}</h4>
            <ul className={cx("divide-y divide-line", o.featureText === "names" && "print:columns-2 print:gap-x-6 print:divide-y-0")}>
              {g.items
                .map((raw) => ({ ...raw, ...txPart(raw.name, raw.description) }))
                .map((f, i) => (
                  <li key={`${f.name}-${i}`} className="break-inside-avoid">
                    <Disclosure
                      className="no-print"
                      summary={
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-medium">{f.name}</span>
                          <span className="text-sm text-ink-soft">{f.source}</span>
                        </span>
                      }
                    >
                      <RulesText>{f.description}</RulesText>
                    </Disclosure>
                    {/* Collapsed <details> don't print reliably, so print gets the text itself (or just the name). */}
                    <div className={cx("print-only", o.featureText === "names" ? "py-0.5" : "py-1")}>
                      <strong>{f.name}</strong> <span className="text-sm">({f.source})</span>
                      {o.featureText === "full" && <RulesText>{f.description}</RulesText>}
                    </div>
                  </li>
                ))}
              {g.later?.map((x) => (
                <li key={`later-${x.name}`} className="no-print flex flex-wrap items-baseline gap-x-2 py-2 text-ink-soft" title={t("Not yet: it unlocks at level {n}.", { n: x.level })}>
                  <Lock aria-hidden className="size-3.5 self-center" />
                  <span className="font-medium">{x.name}</span>
                  <span className="text-sm">{t("From level {n}", { n: x.level })}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    ),
  },
  {
    id: "proficiencies",
    title: msg("Proficiencies & languages"),
    render: (m) => (
      <Rows
        rows={[
          [t("Armor"), m.proficiencies.armor.join(", ") || t("None")],
          [t("Weapons"), m.proficiencies.weapons.join(", ") || t("None")],
          [t("Tools"), m.proficiencies.tools.join(", ") || t("None")],
          [t("Languages"), m.proficiencies.languages.map((l) => txPart(l, "").name).join(", ") || t("None")],
        ]}
      />
    ),
  },
  {
    id: "inventory",
    title: msg("Equipment"),
    isEmpty: (m) => m.inventory.length === 0 && !Object.values(m.coins).some(Boolean),
    render: (m) => (
      <>
        {Object.values(m.coins).some(Boolean) && (
          <p className="mb-2">
            <span className="text-ink-soft">{t("Money:")}</span>{" "}
            {(["pp", "gp", "ep", "sp", "cp"] as const)
              .filter((k) => m.coins[k])
              .map((k) => `${m.coins[k]} ${t(k.toUpperCase())}`)
              .join(", ")}
          </p>
        )}
        <ul className="divide-y divide-line">
          {m.inventory.map((i, n) => (
            <li key={n} className="flex flex-wrap items-baseline gap-x-2 py-1">
              <span className={cx(i.equipped && "font-medium")}>
                {i.quantity > 1 ? `${i.quantity} × ` : ""}
                {i.name}
              </span>
              {i.equipped && <span className="text-sm text-indigo">{t("equipped")}</span>}
              {i.attuned && <span className="text-sm text-gold">{t("attuned")}</span>}
              {i.notes && <span className="text-sm text-ink-soft">{i.notes}</span>}
            </li>
          ))}
        </ul>
      </>
    ),
  },
  {
    id: "story",
    title: msg("Story"),
    isEmpty: (m) =>
      !Object.values({
        ...m.story,
        sections: m.story.sections.map((x) => x.text).join(""),
        backgroundPlace: m.story.backgroundPlace?.name,
        now: [m.story.now?.place, m.story.now?.doing, m.story.now?.note].join(""),
      }).some(Boolean),
    render: (m) => (
      <Rows
        rows={(
          [
            [t("Alignment"), m.story.alignment ? t(m.story.alignment) : ""],
            [t("Backstory"), m.story.backstory],
            [t("Personality"), m.story.personality],
            [t("Goals"), m.story.goals],
            ...m.story.sections.map((x) => [x.title || t("Untitled"), x.text] as [string, string]),
            [t("Campaign"), m.story.campaignNotes],
            [t("Background spent in"), m.story.backgroundPlace?.name ?? ""],
            [t("Now"), [m.story.now?.place, m.story.now?.doing, m.story.now?.note].filter(Boolean).join(", ")],
          ] as [string, string][]
        )
          .filter(([, v]) => v)
          .map(([k, v]) => [k, <MentionText key={k} text={v} />])}
      />
    ),
  },
  {
    id: "notes",
    title: msg("Notes"),
    isEmpty: (m) => !m.notes,
    render: (m) => <MentionText text={m.notes} className="block" />,
  },
];

/** Section order for this character: saved order first, then any sections added since. */
export function orderedSections(c: Character): SheetSection[] {
  const byId = new Map(SHEET_SECTIONS.map((s) => [s.id, s]));
  const saved = c.sheet.order.map((id) => byId.get(id)).filter((s): s is SheetSection => !!s);
  return [...saved, ...SHEET_SECTIONS.filter((s) => !c.sheet.order.includes(s.id))];
}

/** Sheet sections that need the whole width (their own grids of six or three columns). */
const WIDE_SECTIONS = new Set(["abilities", "combat", "skills"]);

export function SheetView({ character: c, registry, onChange }: Props) {
  const [arranging, setArranging] = useState(false);
  const [classic, setClassic] = useState(false);
  const model = deriveSheet(c, registry);
  const sections = orderedSections(c);
  const setSheet = (patch: Partial<Character["sheet"]>) => onChange({ ...c, sheet: { ...c.sheet, ...patch }, updatedAt: new Date().toISOString() });
  const move = (i: number, d: -1 | 1) => {
    const ids = sections.map((s) => s.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setSheet({ order: ids });
  };
  const h = model.header;
  const options: SheetOptions = { featureText: c.sheet.featureText };

  return (
    <PrintFrame>
      <div className="flex flex-col gap-6 max-md:gap-4 print:gap-4">
        {classic && <ClassicSheet model={model} featureText={c.sheet.featureText} onDone={() => setClassic(false)} />}
        {/* Phones: just Print and Arrange; the paper sheet and its options are for computers. */}
        <div className="no-print flex flex-wrap gap-2">
          <Button onClick={() => window.print()} className="max-md:h-8 max-md:text-sm">
            {t("Print or save as PDF")}
          </Button>
          <Button onClick={() => setClassic(true)} className="max-md:hidden">
            {t("Print a paper sheet")}
          </Button>
          <label className="flex items-center gap-2 text-sm max-md:hidden">
            <input type="checkbox" className="size-4" checked={c.sheet.featureText === "full"} onChange={(e) => setSheet({ featureText: e.target.checked ? "full" : "names" })} />
            {t("Print the full text of features")}
            <span className="text-ink-soft">{c.sheet.featureText === "full" ? t("(longer sheet)") : t("(names only, shorter sheet)")}</span>
          </label>
          <Button variant={arranging ? "primary" : "secondary"} onClick={() => setArranging(!arranging)} className="max-md:h-8 max-md:text-sm">
            {arranging ? t("Done arranging") : t("Arrange sections")}
          </Button>
        </div>
        {arranging && (
          <div className="no-print rounded-md border border-line bg-surface p-4">
            <p className="mb-2 text-sm text-ink-soft">{t("Choose which sections show and their order. This only changes this character's sheet.")}</p>
            <ul className="flex flex-col gap-1">
              {sections.map((s, i) => (
                <li key={s.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4"
                    aria-label={t("Show {section}", { section: t(s.title) })}
                    checked={!c.sheet.hidden.includes(s.id)}
                    onChange={(e) => setSheet({ hidden: e.target.checked ? c.sheet.hidden.filter((x) => x !== s.id) : [...c.sheet.hidden, s.id] })}
                  />
                  <span className="flex-1">{t(s.title)}</span>
                  <Button size="sm" variant="quiet" aria-label={t("Move {section} up", { section: t(s.title) })} disabled={i === 0} onClick={() => move(i, -1)}>
                    ↑
                  </Button>
                  <Button size="sm" variant="quiet" aria-label={t("Move {section} down", { section: t(s.title) })} disabled={i === sections.length - 1} onClick={() => move(i, 1)}>
                    ↓
                  </Button>
                </li>
              ))}
            </ul>
            <Button size="sm" className="mt-3" onClick={() => setSheet({ order: [], hidden: [] })}>
              {t("Reset to the default layout")}
            </Button>
          </div>
        )}

        <header className="flex items-center gap-4 border-b-2 border-ink pb-3 print:pb-2">
          {c.appearance?.portrait && <Portrait look={c.appearance} size="lg" alt={t("Portrait of {name}", { name: h.name })} />}
          <div className="min-w-0">
            <h2 className="font-serif text-4xl font-bold tracking-tight">
              {h.name}
              {c.nickname.trim() && <span className="ml-2 text-2xl font-normal text-ink-soft italic">“{c.nickname.trim()}”</span>}
            </h2>
            <p className="mt-1 text-lg">
              {h.classes.map((cl) => `${cl.name} ${cl.level}${cl.subclass ? ` (${cl.subclass})` : ""}`).join(" / ") || t("No class yet")}, {t("level {n}", { n: h.level })}
            </p>
            <p className="text-ink-soft">{[h.species && `${h.species}${h.lineage ? ` (${h.lineage})` : ""}`, h.size, h.background].filter(Boolean).join(", ")}</p>
          </div>
        </header>

        {/* Wide screens: the shorter sections sit in two columns; the ones laid out in a grid of their own span both. */}
        <div className="xl:columns-2 xl:gap-x-10 print:columns-1">
          {sections
            .filter((s) => !c.sheet.hidden.includes(s.id) && !s.isEmpty?.(model))
            .map((s) => (
              <section key={s.id} className={cx("mb-6 break-inside-avoid break-inside-avoid-page print:mb-4", WIDE_SECTIONS.has(s.id) && "xl:[column-span:all]")}>
                <h3 className="mb-2 border-b border-line pb-1 font-serif text-xl font-bold print:text-base print:tracking-wide print:uppercase">{t(s.title)}</h3>
                {s.render(model, options)}
              </section>
            ))}
        </div>
      </div>
    </PrintFrame>
  );
}
