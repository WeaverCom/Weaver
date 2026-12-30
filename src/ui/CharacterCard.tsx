/**
 * A read-only look at someone else's character, for the GM: the numbers a GM needs at the table up top
 * (AC, hit points, passive Perception, save DC…), abilities, then tabs for the details. A pop-up,
 * built to read on any screen and with any font, unlike the print sheet.
 *
 * Everything named here that is a pack entry (class, species, background, spells, items, feats, skills,
 * proficiencies) opens its rules text in a second pop-up, over this one. Nothing is specific to a class or a book: the
 * lists come from the sheet model (core/sheet.ts) and the character's own data.
 */
import { nameFromRef } from "../core/registry";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Activity, ArrowLeft, Backpack, BookOpen, Feather, ScrollText, Swords, WandSparkles } from "lucide-react";
import type { LedgerEntry } from "../core/gmRecords";
import { ActivityFeed } from "./activity";
import type { Character } from "../core/character";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import { characterLine, fieldValue, findSystem, systemModel, trackStates, type SystemEntry } from "../core/system";
import { StitchedBoxes } from "./SystemGoals";
import { deriveSheet, type Named, type SheetModel } from "../core/sheet";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button, cx, fmtMod, RulesText, spellLevelName, Tabs } from "./kit";
import { EntityDetail } from "./EntityDetail";
import { Sigil } from "./Sigil";
import { STORY_FIELDS } from "./fields";
import { AppearanceView } from "./Appearance";
import { languageEntry } from "../core/languages";
import { languageName } from "./languageName";
import { txName } from "@/i18n/content";
import { t } from "@/i18n";

type View = "combat" | "skills" | "spells" | "features" | "gear" | "story" | "activity";

/** Opens a pack entry over the pop-up. */
const PeekContext = createContext<{ registry: ContentRegistry; open: (ref: string) => void } | null>(null);

/** The entry a name stands for: its ref when known, else an exact name match in the packs (proficiencies, languages). */
function resolve(registry: ContentRegistry, item: Named): IndexedEntity | undefined {
  if (item.ref) return registry.get(item.ref);
  const name = item.name.trim().toLowerCase();
  return name ? registry.search(item.name, undefined, 30).find((e) => e.name.toLowerCase() === name) : undefined;
}

/** A name that opens its rules text when there is an entry behind it; plain text otherwise. */
function Entry({ item, className, children }: { item: Named; className?: string; children?: ReactNode }) {
  const ctx = useContext(PeekContext);
  const e = ctx ? resolve(ctx.registry, item) : undefined;
  if (!e || !ctx) return <span className={className}>{children ?? item.name}</span>;
  return (
    <button
      type="button"
      onClick={() => ctx.open(e.ref)}
      title={t("Read what {name} does", { name: txName(e) })}
      className={cx("min-h-6 cursor-pointer text-left underline decoration-indigo/40 decoration-dotted underline-offset-4 hover:text-indigo hover:decoration-indigo", className)}
    >
      {children ?? txName(e)}
    </button>
  );
}

function Stat({ label, value, hint, strong }: { label: string; value: ReactNode; hint?: string; strong?: boolean }) {
  return (
    <div className={cx("flex min-w-0 flex-col rounded-lg border px-3 py-2", strong ? "border-indigo/50 bg-indigo-wash/50" : "border-line bg-surface")}>
      <span className="font-serif text-2xl leading-tight font-bold">{value}</span>
      <span className="text-xs font-medium break-words text-ink-soft">{label}</span>
      {hint && <span className="text-xs break-words text-ink-soft">{hint}</span>}
    </div>
  );
}

function Chips({ items }: { items: Named[] }) {
  if (!items.length) return <span className="text-sm text-ink-soft">–</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((x, i) => (
        <span key={`${x.ref ?? x.name}-${i}`} className="rounded-md border border-line bg-surface px-2 py-0.5 text-sm">
          <Entry item={x} />
        </span>
      ))}
    </div>
  );
}

const names = (xs: string[]): Named[] => xs.map((name) => ({ name }));

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-serif text-sm font-bold text-ink-soft">{title}</h3>
      {children}
    </section>
  );
}

/** How long a just-opened entry ignores being closed: the second tap of a double tap lands beside it, or on a button. */
const SETTLE_MS = 400;

/** An entry's rules text over the card, which stays in sight behind it. Phones: a sheet that rises from the bottom. */
function EntryPopup({ entry, registry, back, onClose }: { entry: IndexedEntity | undefined; registry: ContentRegistry; back: string; onClose: () => void }) {
  const openedAt = useRef(0);
  useEffect(() => {
    if (entry) openedAt.current = performance.now();
  }, [entry]);
  // What it last showed stays while it leaves.
  const [last, setLast] = useState(entry);
  if (entry && entry !== last) setLast(entry);
  const e = entry ?? last;
  const close = () => {
    if (performance.now() - openedAt.current > SETTLE_MS) onClose();
  };
  return (
    <Dialog open={!!entry} onOpenChange={(o) => !o && close()}>
      <DialogContent
        aria-describedby={undefined}
        className={cx(
          "flex max-h-[80dvh] flex-col gap-0 overflow-hidden border border-indigo/60 p-0 shadow-2xl sm:max-w-2xl",
          "max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:data-open:slide-in-from-bottom-10",
        )}
      >
        <DialogTitle className="sr-only">{e && txName(e)}</DialogTitle>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pt-10 sm:p-5 sm:pt-10">{e && <EntityDetail e={e} registry={registry} />}</div>
        <div className="border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button onClick={close} className="max-sm:w-full">
            <ArrowLeft /> <span className="min-w-0 truncate">{t("Back to {name}", { name: back })}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A character of a game with its own system, at a glance: its numbers, what it works towards, what it took and wrote. */
function SystemSummary({ c, sys, registry }: { c: Character; sys: SystemEntry; registry: ContentRegistry }) {
  const { vars, derived } = systemModel(c, sys, registry);
  const tracks = trackStates(c, sys, registry);
  const goals = c.sys.goals.filter((g) => !g.ended);
  const written = sys.fields.flatMap((f) => {
    const v = fieldValue(c, sys, f.id);
    return typeof v === "string" && v.trim() ? [{ id: f.id, name: f.name, text: v }] : [];
  });
  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {sys.stats.map((s) => (
          <Stat key={s.id} strong label={s.name} value={vars[s.id] ?? 0} />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {tracks.map((x) => (
          <Stat key={x.id} label={x.name} value={`${x.current} / ${x.max}`} />
        ))}
        {derived.map((d) => (
          <Stat key={d.id} label={d.name} value={d.value ?? "–"} />
        ))}
      </div>
      {goals.length > 0 && (
        <Section title={t("Goals")}>
          <ul className="flex flex-col gap-2">
            {goals.map((g) => {
              const kind = sys.goals.find((k) => k.id === g.kind);
              return (
                <li key={g.id}>
                  <span className="font-medium">{g.name}</span>
                  {kind && <StitchedBoxes ticks={g.ticks} kind={kind} small />}
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      {c.sys.picks.length > 0 && (
        <Section title={t("Features")}>
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            {c.sys.picks.map((p, i) => (
              <Entry key={i} item={{ name: nameFromRef(p.ref), ref: p.ref }} />
            ))}
          </p>
        </Section>
      )}
      {written.map((f) => (
        <Section key={f.id} title={f.name}>
          <p className="whitespace-pre-line">{f.text}</p>
        </Section>
      ))}
    </>
  );
}

export function CharacterCard({
  character,
  registry,
  onClose,
  note,
  ledger = [],
}: {
  character: Character | null;
  registry: ContentRegistry;
  ledger?: LedgerEntry[];
  onClose: () => void;
  note?: string;
}) {
  const sheet = useMemo<SheetModel | undefined>(() => {
    if (!character) return undefined;
    try {
      return deriveSheet(character, registry);
    } catch {
      return undefined;
    }
  }, [character, registry]);
  const [view, setView] = useState<View>("combat");
  /** The entry open over the card. */
  const [peek, setPeek] = useState<string | null>(null);
  const casting = sheet ? sheet.spellcasting.sources.length > 0 || sheet.spellcasting.granted.length > 0 || sheet.spellcasting.choices.length > 0 : false;
  const shownView = view === "spells" && !casting ? "combat" : view;
  const ctx = useMemo(() => ({ registry, open: setPeek }), [registry]);
  const close = () => {
    setPeek(null);
    onClose();
  };

  const header = sheet?.header;
  const system = character ? findSystem(registry, character.ruleset) : undefined;
  const story = character
    ? [
        ...STORY_FIELDS.filter(([k]) => character.story[k]?.trim()).map(([k, label]) => ({ key: k as string, title: t(label), text: character.story[k] })),
        ...character.story.sections.filter((x) => x.text.trim()).map((x) => ({ key: x.id, title: x.title || t("Untitled"), text: x.text })),
      ]
    : [];

  return (
    <Dialog open={!!character} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[90vh] w-[calc(100%-1.5rem)] max-w-4xl gap-0 overflow-x-hidden overflow-y-auto p-0 sm:max-w-4xl">
        <PeekContext.Provider value={ctx}>
          {character && (
            <>
              <header className="flex min-w-0 items-start gap-4 border-b border-line p-5 pr-12">
                <Sigil character={character} registry={registry} size="lg" className="hidden shrink-0 sm:block" />
                <div className="min-w-0">
                  <DialogTitle className="font-serif text-3xl leading-tight font-bold break-words">{character.name}</DialogTitle>
                  {header && (
                    <p className="text-lg">
                      {character.classes.length
                        ? character.classes.map((cl, i) => (
                            <span key={cl.classRef}>
                              {i > 0 && " / "}
                              <Entry item={{ name: header.classes[i]?.name ?? nameFromRef(cl.classRef), ref: cl.classRef }} /> {cl.level}
                              {cl.subclassRef && (
                                <>
                                  {" ("}
                                  <Entry item={{ name: header.classes[i]?.subclass ?? nameFromRef(cl.subclassRef), ref: cl.subclassRef }} />
                                  {")"}
                                </>
                              )}
                            </span>
                          ))
                        : system
                          ? characterLine(character, system)
                          : t("Not started")}
                      {header.level > 0 && <span className="text-ink-soft">, {t("Level {n}", { n: header.level })}</span>}
                    </p>
                  )}
                  {header && (
                    <p className="flex flex-wrap gap-x-1.5 text-ink-soft">
                      {[
                        header.refs.species && (
                          <Entry key="sp" item={header.refs.species}>
                            {`${header.species}${header.lineage ? ` (${header.lineage})` : ""}`}
                          </Entry>
                        ),
                        header.size && <span key="size">{header.size}</span>,
                        header.refs.background && <Entry key="bg" item={header.refs.background} />,
                      ]
                        .filter(Boolean)
                        .flatMap((x, i) => (i ? [<span key={`dot${i}`}>·</span>, x] : [x]))}
                    </p>
                  )}
                  <DialogDescription className="mt-1 text-xs text-ink-soft">{note ?? t("Read-only, updated {date}", { date: character.updatedAt.slice(0, 10) })}</DialogDescription>
                </div>
              </header>

              {system ? (
                <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-5">
                  <SystemSummary c={character} sys={system} registry={registry} />
                </div>
              ) : !sheet ? (
                <p className="p-5 text-ink-soft">{t("This character uses content that isn't installed here, so its numbers can't be shown.")}</p>
              ) : (
                <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-5">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Stat strong label={t("Armor Class")} value={sheet.combat.ac} hint={sheet.combat.acSource} />
                    <Stat
                      strong
                      label={t("Hit points")}
                      value={sheet.combat.maxHp}
                      hint={sheet.combat.hitDice.length ? t("Hit dice: {dice}", { dice: sheet.combat.hitDice.join(" + ") }) : undefined}
                    />
                    <Stat strong label={t("Passive Perception")} value={sheet.combat.passivePerception} />
                    <Stat
                      strong
                      label={t("Spell save DC")}
                      value={sheet.spellcasting.sources.length ? [...new Set(sheet.spellcasting.sources.map((s) => s.saveDc))].join(" / ") : "–"}
                      hint={
                        sheet.spellcasting.sources.length ? t("Spell attack {bonus}", { bonus: [...new Set(sheet.spellcasting.sources.map((s) => fmtMod(s.attackBonus)))].join(" / ") }) : undefined
                      }
                    />
                  </div>
                  <div className="-mt-3 grid grid-cols-3 gap-2">
                    <Stat label={t("Initiative")} value={fmtMod(sheet.combat.initiative)} />
                    <Stat label={t("Speed")} value={t("{n} ft", { n: sheet.combat.speed })} />
                    <Stat label={t("Proficiency bonus")} value={fmtMod(sheet.header.proficiencyBonus)} />
                  </div>
                  {/* A line of its own: some characters know many, and all of them should be read. */}
                  <p className="-mt-3 flex flex-wrap items-baseline gap-x-3 rounded-lg border border-line bg-surface px-3 py-2">
                    <span className="text-xs font-medium text-ink-soft">{t("Languages")}</span>
                    <span className="min-w-0 font-semibold break-words">{sheet.proficiencies.languages.map((l) => languageName(registry, l)).join(", ") || "–"}</span>
                  </p>

                  <Section title={t("Abilities and saving throws")}>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {sheet.abilities.map((a) => (
                        <div key={a.ability} className="flex min-w-0 flex-col items-center rounded-lg border border-line bg-surface px-1 py-2 text-center" title={t(a.name)}>
                          <span className="text-xs font-bold tracking-wide text-ink-soft">{t(a.ability.toUpperCase())}</span>
                          <span className="font-serif text-3xl leading-tight font-bold">{fmtMod(a.modifier)}</span>
                          <span className="text-xs text-ink-soft">{a.score}</span>
                          <span
                            className={cx("mt-1 rounded-md px-2 py-0.5 text-xs", a.saveProficient ? "bg-indigo text-on-indigo" : "bg-sunken text-ink-soft")}
                            title={a.saveProficient ? t("Proficient in this saving throw") : undefined}
                          >
                            {t("Save {bonus}", { bonus: fmtMod(a.save) })}
                          </span>
                        </div>
                      ))}
                    </div>
                  </Section>

                  <div className="-mx-4 min-w-0 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
                    <Tabs
                      label={t("Details")}
                      value={shownView}
                      onChange={setView}
                      className="w-max"
                      options={[
                        [
                          "combat",
                          <>
                            <Swords aria-hidden /> {t("Combat")}
                          </>,
                        ],
                        [
                          "skills",
                          <>
                            <Feather aria-hidden /> {t("Skills")}
                          </>,
                        ],
                        ...(casting
                          ? ([
                              [
                                "spells",
                                <>
                                  <WandSparkles aria-hidden /> {t("Spells")}
                                </>,
                              ],
                            ] as [View, ReactNode][])
                          : []),
                        [
                          "features",
                          <>
                            <BookOpen aria-hidden /> {t("Features")}
                          </>,
                        ],
                        [
                          "gear",
                          <>
                            <Backpack aria-hidden /> {t("Gear")}
                          </>,
                        ],
                        [
                          "story",
                          <>
                            <ScrollText aria-hidden /> {t("Appearance & story")}
                          </>,
                        ],
                        [
                          "activity",
                          <>
                            <Activity aria-hidden /> {t("Activity")}
                          </>,
                        ],
                      ]}
                    />
                  </div>
                  <p className="-mt-3 text-xs text-ink-soft">{t("Underlined names open their rules text.")}</p>

                  {shownView === "combat" && (
                    <div className="flex flex-col gap-5">
                      <Section title={t("Attacks")}>
                        {sheet.attacks.length === 0 ? (
                          <span className="text-sm text-ink-soft">–</span>
                        ) : (
                          <ul className="flex flex-col gap-2">
                            {sheet.attacks.map((a) => (
                              <li key={a.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-lg border border-line bg-surface px-3 py-2">
                                <Entry item={{ name: a.name, ref: a.ref }} className="min-w-[8rem] flex-1 font-semibold" />
                                <span>
                                  <span className="text-xs text-ink-soft">{t("To hit")} </span>
                                  <strong>{fmtMod(a.attackBonus)}</strong>
                                </span>
                                <span>
                                  <span className="text-xs text-ink-soft">{t("Damage")} </span>
                                  <strong>{a.damage}</strong>
                                </span>
                                {a.notes.length > 0 && <span className="w-full text-sm text-ink-soft">{a.notes.join(", ")}</span>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </Section>
                      <Section title={t("Proficiencies")}>
                        <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[8rem_1fr]">
                          {(
                            [
                              [t("Armor"), sheet.proficiencies.armor],
                              [t("Weapons"), sheet.proficiencies.weapons],
                              [t("Tools"), sheet.proficiencies.tools],
                              [t("Languages"), sheet.proficiencies.languages],
                            ] as const
                          ).map(([label, list]) => (
                            <div key={label} className="contents">
                              <dt className="text-sm text-ink-soft">{label}</dt>
                              <dd>
                                <Chips items={list === sheet.proficiencies.languages ? list.map((name) => ({ name, ref: languageEntry(registry, name, character.ruleset)?.ref })) : names(list)} />
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </Section>
                    </div>
                  )}

                  {shownView === "skills" && (
                    <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                      {[...sheet.skills]
                        .sort((x, y) => t(x.skill).localeCompare(t(y.skill)))
                        .map((s) => (
                          <li key={s.skill} className={cx("flex items-center gap-3 rounded-md px-2 py-1", (s.proficient || s.expertise) && "bg-indigo-wash/50")}>
                            <span className="w-9 text-right font-mono font-bold">{fmtMod(s.modifier)}</span>
                            <Entry item={{ name: s.skill, ref: s.ref }} className={cx("min-w-0 flex-1 truncate", (s.proficient || s.expertise) && "font-semibold")}>
                              {t(s.skill)}
                            </Entry>
                            <span className="text-xs text-ink-soft">{t(String(s.ability).toUpperCase())}</span>
                            {s.expertise ? (
                              <span className="text-xs font-medium text-gold">{t("Expertise")}</span>
                            ) : s.proficient ? (
                              <span className="text-xs font-medium text-indigo">{t("Trained")}</span>
                            ) : (
                              <span className="w-12" />
                            )}
                          </li>
                        ))}
                    </ul>
                  )}

                  {shownView === "spells" && (
                    <div className="flex flex-col gap-4">
                      {(sheet.spellcasting.slots.slots.some((n) => n > 0) || sheet.spellcasting.slots.pact) && (
                        <Section title={t("Spell slots")}>
                          <div className="flex flex-wrap gap-2">
                            {sheet.spellcasting.slots.slots.map((n, i) =>
                              n > 0 ? (
                                <span key={i} className="rounded-md border border-line bg-surface px-2.5 py-1 text-sm">
                                  {spellLevelName(i + 1)}: <strong>{n}</strong>
                                </span>
                              ) : null,
                            )}
                            {sheet.spellcasting.slots.pact && (
                              <span className="rounded-md border border-line bg-surface px-2.5 py-1 text-sm">
                                {t("Pact slots")}: <strong>{sheet.spellcasting.slots.pact.count}</strong> ({spellLevelName(sheet.spellcasting.slots.pact.level)})
                              </span>
                            )}
                          </div>
                        </Section>
                      )}
                      {sheet.spellcasting.sources.map((s) => (
                        <section key={s.ref} className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3">
                          <p className="flex flex-wrap items-baseline gap-x-4">
                            <Entry item={{ name: s.name, ref: s.ref }} className="font-serif text-lg font-bold" />
                            <span className="text-sm text-ink-soft">
                              {t("Save DC {dc}, attack {bonus}, {ability}", { dc: s.saveDc, bonus: fmtMod(s.attackBonus), ability: t(String(s.ability).toUpperCase()) })}
                            </span>
                          </p>
                          <div className="grid gap-2 sm:grid-cols-[7rem_1fr]">
                            <span className="text-sm text-ink-soft">{t("Cantrips")}</span>
                            <Chips items={s.cantripSpells} />
                            <span className="text-sm text-ink-soft">{t("Prepared")}</span>
                            <Chips items={s.preparedSpells} />
                          </div>
                        </section>
                      ))}
                      {sheet.spellcasting.granted.length > 0 && (
                        <Section title={t("Always prepared")}>
                          <Chips items={sheet.spellcasting.granted.map((g) => ({ name: g.name, ref: g.ref }))} />
                        </Section>
                      )}
                      {sheet.spellcasting.choices.map((c) => (
                        <Section key={`${c.source}-${c.spellLevel}`} title={`${c.source}, ${spellLevelName(c.spellLevel)}`}>
                          <Chips items={c.spells} />
                        </Section>
                      ))}
                    </div>
                  )}

                  {shownView === "features" && (
                    <div className="flex flex-col gap-4">
                      {sheet.features.map((g) => (
                        <Section key={g.id} title={g.title}>
                          <ul className="flex flex-col gap-1.5">
                            {g.items.map((f) => (
                              <li key={`${f.source}-${f.name}`}>
                                <details className="rounded-lg border border-line bg-surface">
                                  <summary className="flex cursor-pointer items-baseline gap-3 px-3 py-2 marker:text-ink-soft">
                                    <span className="font-semibold">{f.name}</span>
                                    <span className="ml-auto text-xs text-ink-soft">{f.source}</span>
                                  </summary>
                                  <div className="flex flex-col gap-2 border-t border-line px-3 py-2 text-sm">
                                    <RulesText>{f.description}</RulesText>
                                    {f.ref && (
                                      <Entry item={{ name: f.name, ref: f.ref }} className="w-fit text-sm">
                                        {t("Full entry")}
                                      </Entry>
                                    )}
                                  </div>
                                </details>
                              </li>
                            ))}
                          </ul>
                        </Section>
                      ))}
                    </div>
                  )}

                  {shownView === "gear" && (
                    <div className="flex flex-col gap-4">
                      <Section title={t("Coins")}>
                        <div className="flex flex-wrap gap-2">
                          {Object.entries(sheet.coins).map(([k, v]) => (
                            <span key={k} className="rounded-md border border-line bg-surface px-2.5 py-1 text-sm">
                              <strong>{v}</strong> {t(k.toUpperCase())}
                            </span>
                          ))}
                        </div>
                      </Section>
                      <Section title={t("Equipment")}>
                        {sheet.inventory.length === 0 ? (
                          <span className="text-sm text-ink-soft">–</span>
                        ) : (
                          <ul className="flex flex-col gap-1">
                            {sheet.inventory.map((i, n) => (
                              <li key={`${i.name}-${n}`} className="flex flex-wrap items-baseline gap-x-3 border-b border-line py-1 last:border-0">
                                <span className={cx("min-w-0 flex-1", i.equipped && "font-semibold")}>
                                  {i.quantity > 1 && <span className="text-ink-soft">{i.quantity}× </span>}
                                  <Entry item={{ name: i.name, ref: i.ref }} />
                                </span>
                                {i.equipped && <span className="text-xs font-medium text-indigo">{t("Equipped")}</span>}
                                {i.attuned && <span className="text-xs font-medium text-gold">{t("Attuned")}</span>}
                                {i.notes && <span className="w-full text-sm text-ink-soft">{i.notes}</span>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </Section>
                    </div>
                  )}

                  {shownView === "activity" && <ActivityFeed party={[character]} registry={registry} limit={60} ledger={ledger.filter((e) => e.characterId === character.id)} />}

                  {shownView === "story" && (
                    <div className="flex flex-col gap-4">
                      <AppearanceView character={character} />
                      {story.map((x) => (
                        <Section key={x.key} title={x.title}>
                          <p className="font-serif text-[1.05rem] whitespace-pre-line">{x.text}</p>
                        </Section>
                      ))}
                      {story.length === 0 && !character.appearance.portrait && !character.appearance.description.trim() && (
                        <p className="text-ink-soft">{t("The player hasn't written a story yet.")}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
          <EntryPopup entry={peek ? registry.get(peek) : undefined} registry={registry} back={character?.name ?? ""} onClose={() => setPeek(null)} />
        </PeekContext.Provider>
      </DialogContent>
    </Dialog>
  );
}
