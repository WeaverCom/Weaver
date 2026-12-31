import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Creature, creatureOf } from "./Creature";
import { dyeOf } from "./Sigil";
import { nameFromRef } from "../core/registry";
import { MentionArea } from "./mentions";
import { Dices, Download, Ellipsis, Sparkles, Trash2, Zap } from "lucide-react";
import type { Campaign } from "../core/campaign";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import {
  adjustTrack,
  dropFeature,
  payUse,
  useInfo,
  fieldValue,
  groupSlots,
  labelOf,
  levelForXp,
  levelText,
  pickFeature,
  rankBudgetFor,
  rankPointsSpent,
  holds,
  makeRoll,
  rollStats,
  restSystem,
  restoreSystem,
  rollSpecs,
  sectionsOf,
  setField,
  setLevel,
  setRank,
  setStat,
  setTrack,
  statBudgetFor,
  statPointsSpent,
  statValue,
  stepsOf,
  systemModel,
  systemProblems,
  trackStates,
  type SystemEntry,
  type WidgetDef,
} from "../core/system";
import { stillActive } from "../core/rest";
import type { SystemEffect } from "../core/schema";
import { toast } from "sonner";
import { Inventory } from "./Inventory";
import { AppearanceEditor } from "./Appearance";
import { Customize, useParts } from "./Arrange";
import { withEvents } from "../core/activity";
import { DiceTray, onRoll, rollReport, UndoButton } from "./DiceTray";
import { useUndoHistory } from "./undoHistory";
import { rollDie } from "./dice";
import { RestDialog } from "./RestDialog";
import { CompanionsTab, Pips } from "./PlayView";
import { GoalsWidget } from "./SystemGoals";
import { changesText, faces, MoveDialog, needsMove } from "./SystemMove";
import { STORY_FIELDS } from "./fields";
import { Badge, Button, Chip, cx, Disclosure, inputClass, Note, ON_PANEL, SelectBox, Tabs } from "./kit";
import { Picker } from "./Picker";
import { Taken } from "./Spells";
import { ask } from "./confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { t } from "@/i18n";

interface Props {
  character: Character;
  registry: ContentRegistry;
  system: SystemEntry;
  onChange: (c: Character) => void;
  onDelete: () => void;
  onExport: () => void;
  assistantOpen: boolean;
  onToggleAssistant: () => void;
  campaign?: Campaign;
}

/** One of the game's own rests: at once, unless something on the character may have ended with it. */
function SystemRest({ c, sys, registry, onChange, rest: r }: Ctx & { rest: SystemEntry["rests"][number] }) {
  const [open, setOpen] = useState(false);
  const rest = () => restSystem(c, sys, r.id, registry);
  return (
    <>
      <Button title={r.description || undefined} onClick={() => (stillActive(c, registry).length ? setOpen(true) : onChange(rest()))}>
        {r.name}
      </Button>
      <RestDialog
        open={open}
        title={r.name}
        description={r.description}
        action={t("Finish the rest")}
        rest={rest}
        registry={registry}
        onFinish={(next) => {
          onChange(next);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

interface Ctx {
  c: Character;
  sys: SystemEntry;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
  campaign?: Campaign;
  /** Opens a roll that asks or offers something (SystemMove.tsx). */
  onMove?: (roll: string, goal?: string) => void;
}

const BUILD = "__build";
const card = "rounded-lg border border-line bg-surface p-4";

/**
 * A character of a homebrew game system. The system (a `system` entry in a pack) says what the pages of the
 * sheet are and what each is made of, how a character is built step by step, and the words used; the player
 * can then rearrange, hide and compact any page whatever the system says. It borrows the rest of Weaver
 * (items, conditions, companions, story, portrait, dice tray) only where the system uses it.
 */
export function SystemView({ character: c, registry, system: sys, onChange: onSave, onDelete, onExport, assistantOpen, onToggleAssistant, campaign }: Props) {
  // Rolls join the character's log, from the character as it is after what the roll itself changed.
  const latest = useRef(c);
  latest.current = c;
  const save = useRef(onSave);
  save.current = onSave;
  const put = useCallback((next: Character) => {
    latest.current = next;
    save.current(next);
  }, []);
  // Only the fields a change touched go back: what arrived from the campaign meanwhile, and the rolls, stay.
  const history = useUndoHistory(c.id, c, (next) => put({ ...next, updatedAt: new Date().toISOString() }), ["updatedAt", "log"]);
  const record = useRef(history.record);
  record.current = history.record;
  const onChange = useCallback(
    (next: Character) => {
      record.current(next);
      put(next);
    },
    [put],
  );
  // Only noted down: there's nothing in a roll to take back.
  useEffect(() => onRoll((r) => put(withEvents(latest.current, [{ kind: "roll", name: r.label, amount: r.total, detail: r.detail }]))), [put]);
  const { vars } = systemModel(c, sys, registry);
  const sections = sectionsOf(sys).filter((s) => holds(s.when, vars));
  const problems = systemProblems(c, sys, registry);
  // Someone who isn't finished yet opens where they're made.
  const [tab, setTab] = useState<string>(problems.length ? BUILD : (sections[0]?.id ?? BUILD));
  const tabParts = [...sections.map((s) => ({ id: s.id, label: s.id === "sheet" ? labelOf(sys, "sheet", s.name) : s.name })), { id: BUILD, label: labelOf(sys, "build", t("Build")) }];
  const tabs = useParts(c, "sys.tabs", tabParts);
  const shown = tabs.visible;
  const current = shown.some((p) => p.id === tab) ? tab : (shown[0]?.id ?? BUILD);
  const ctx: Ctx = { c, sys, registry, onChange, campaign };
  const section = sections.find((s) => s.id === current);

  return (
    <div className="flex flex-col">
      <header
        style={c.accent ? undefined : ({ "--banner": dyeOf(c, registry), "--on-banner": "var(--on-dye)" } as CSSProperties)}
        className="panel no-print flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4 md:px-6"
      >
        <Creature name={creatureOf(c)} className="size-24 shrink-0" />
        <div className="min-w-[min(12rem,100%)] flex-1">
          <input
            aria-label={t("Character name")}
            value={c.name}
            onChange={(e) => onChange({ ...c, name: e.target.value || t("Unnamed"), updatedAt: new Date().toISOString() })}
            className="-ml-1 w-full bg-transparent px-1 font-serif text-4xl font-bold underline-offset-4 outline-none hover:underline hover:decoration-dotted hover:decoration-1 focus:underline focus:decoration-1"
          />
          <p>
            {sys.name}
            {sys.levels ? `, ${labelOf(sys, "level", t("Level"))} ${levelText(sys, c.sys.level)}` : ""}
            {problems.length > 0 ? `, ${t("{n} to do", { n: problems.length })}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button className={ON_PANEL} aria-pressed={assistantOpen} onClick={onToggleAssistant}>
            <Sparkles /> {assistantOpen ? t("Hide assistant") : t("Ask the assistant")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button aria-label={t("More actions")} className={cx("px-2.5", ON_PANEL)}>
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onExport}>
                <Download /> {t("Export character")}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash2 /> {t("Delete character")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Room at the end, so Undo and the dice never cover the last buttons. */}
      <div className="flex flex-col gap-5 px-4 pt-5 pb-40 md:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            label={t("Character sections")}
            value={current}
            onChange={setTab}
            options={shown.map((p) => [p.id, p.id === BUILD && problems.length ? t("{name} ({n} to do)", { name: p.label, n: problems.length }) : p.label])}
          />
          <span className="ml-auto">
            <Customize
              character={c}
              onChange={onChange}
              groups={[
                { id: "pages", label: t("Pages"), screen: "sys.tabs", parts: tabParts, compactable: false },
                ...(section && section.widgets.length > 1
                  ? [
                      {
                        id: "page",
                        label: section.id === "sheet" ? labelOf(sys, "sheet", section.name) : section.name,
                        screen: `sys.page.${section.id}`,
                        parts: section.widgets.map((w) => ({ id: w.id, label: w.title ?? defaultTitle(sys, w) })),
                      },
                    ]
                  : []),
              ]}
            />
          </span>
        </div>

        {current === BUILD ? <BuildTab {...ctx} problems={problems} stepwise onDone={sections[0] && (() => setTab(sections[0].id))} /> : section && <SectionPage {...ctx} section={section} />}
        <DiceTray
          checks={[]}
          onlyOpen={current === BUILD}
          undo={<UndoButton onUndo={history.undo} canUndo={history.canUndo} onRedo={history.redo} canRedo={history.canRedo} hint={t("Takes back your last change to this character")} />}
        />
      </div>
    </div>
  );
}

/** One page of the sheet: its widgets, in the system's order unless the player rearranged them. */
function SectionPage({ section, ...ctx }: Ctx & { section: ReturnType<typeof sectionsOf>[number] }) {
  const screen = `sys.page.${section.id}`;
  const { vars } = systemModel(ctx.c, ctx.sys, ctx.registry);
  const parts = section.widgets.filter((w) => holds(w.when, vars)).map((w) => ({ id: w.id, label: w.title ?? defaultTitle(ctx.sys, w) }));
  const arranged = useParts(ctx.c, screen, parts);
  const [move, setMove] = useState<{ roll: string; goal?: string } | null>(null);
  return (
    <div className="flex flex-col gap-4">
      {move && <MoveDialog c={ctx.c} sys={ctx.sys} registry={ctx.registry} onChange={ctx.onChange} start={move.roll} goal={move.goal} onClose={() => setMove(null)} />}
      {arranged.visible.map((p) => {
        const w = section.widgets.find((x) => x.id === p.id)!;
        return <Widget key={w.id} {...ctx} onMove={(roll, goal) => setMove({ roll, goal })} widget={w} compact={p.compact} />;
      })}
      {section.widgets.length === 0 && <p className="text-ink-soft">{t("Nothing on this page yet.")}</p>}
    </div>
  );
}

/**
 * A game system in a small frame, to try while making it: the sheet and the steps of making a character,
 * with a made-up character that is saved nowhere.
 */
export function SystemTryOut({ character: c, registry, system: sys, onChange }: Pick<Props, "character" | "registry" | "system" | "onChange">) {
  const { vars } = systemModel(c, sys, registry);
  const sections = sectionsOf(sys).filter((s) => holds(s.when, vars));
  const [tab, setTab] = useState<string>("");
  const section = tab === BUILD ? undefined : (sections.find((s) => s.id === tab) ?? sections[0]);
  const ctx: Ctx = { c, sys, registry, onChange };
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Tabs
        scroll
        label={t("Character sections")}
        value={section?.id ?? BUILD}
        onChange={setTab}
        options={[...sections.map((s): [string, string] => [s.id, s.id === "sheet" ? labelOf(sys, "sheet", s.name) : s.name]), [BUILD, labelOf(sys, "build", t("Build"))]]}
      />
      {section ? <SectionPage {...ctx} section={section} /> : <BuildTab {...ctx} problems={systemProblems(c, sys, registry)} />}
    </div>
  );
}

/** What an effect does, in words: "+2 Health", "×2 Speed", "at least 5 Defense". */
export function effectText(e: SystemEffect, sys: Pick<SystemEntry, "stats" | "derived" | "tracks" | "rolls" | "skills" | "groups">): string {
  const id = e.target.slice(e.target.indexOf(":") + 1);
  const name = [...sys.stats, ...sys.derived, ...sys.tracks, ...sys.rolls, ...sys.skills, ...sys.groups].find((x) => x.id === id || `skill_${x.id}` === id)?.name ?? id;
  const v = e.value;
  const what =
    e.op === "multiply"
      ? `×${v} ${name}`
      : e.op === "set"
        ? `${name} = ${v}`
        : e.op === "minimum"
          ? t("{name} at least {value}", { name, value: v })
          : e.op === "atMost"
            ? t("{name} at most {value}", { name, value: v })
            : `${v.startsWith("-") ? "" : "+"}${v} ${name}`;
  return e.when ? `${what} (${t("when {cond}", { cond: e.when })})` : what;
}

const TITLES: Record<WidgetDef["kind"], string> = {
  stats: "Stats",
  derived: "Numbers",
  tracks: "Tracks",
  rolls: "Rolls",
  rests: "Rests",
  skills: "Skills",
  features: "Features",
  fields: "About your character",
  items: "Items",
  conditions: "Conditions",
  companions: "Companions",
  story: "Story",
  appearance: "Appearance",
  text: "Notes",
  goals: "Goals",
};
const defaultTitle = (sys: SystemEntry, w: WidgetDef) => {
  const key = w.kind as keyof SystemEntry["labels"];
  return sys.labels[key] ?? t(TITLES[w.kind]);
};

function only<T extends { id: string }>(list: T[], ids: string[]) {
  return ids.length ? list.filter((x) => ids.includes(x.id)) : list;
}

/** Draws one widget by its kind. */
function Widget({ widget: w, compact, ...ctx }: Ctx & { widget: WidgetDef; compact: boolean }) {
  const { c, sys, registry, onChange } = ctx;
  const title = w.title ?? defaultTitle(sys, w);
  switch (w.kind) {
    case "stats": {
      const stats = only(sys.stats, w.ids);
      if (!stats.length) return null;
      const m = systemModel(c, sys, registry);
      return (
        <section className={cx("grid gap-2", compact ? "grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))]" : "grid-cols-3 sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]")} aria-label={title}>
          {stats.map((s) => (
            <div key={s.id} className={cx("rounded-lg border border-line bg-surface text-center", compact ? "p-1.5" : "p-3")} title={s.description || undefined}>
              <p className="font-serif text-sm font-bold text-ink-soft">{s.abbr || s.name}</p>
              <p className={cx("font-serif font-bold", compact ? "text-2xl" : "text-4xl")}>{m.vars[s.id] ?? statValue(c, sys, s.id)}</p>
              {!compact && s.abbr && s.abbr !== s.name && <p className="text-sm text-ink-soft">{s.name}</p>}
            </div>
          ))}
        </section>
      );
    }
    case "derived": {
      const m = systemModel(c, sys, registry);
      const list = only(m.derived, w.ids);
      if (!list.length) return null;
      return (
        <section aria-label={title} className="flex flex-col gap-2">
          <div className={cx("grid gap-2", compact ? "grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))]" : "grid-cols-[repeat(auto-fill,minmax(8rem,1fr))]")}>
            {list.map((d) => (
              <div
                key={d.id}
                className={cx("rounded-lg border border-line bg-surface text-center", compact ? "p-1.5" : "p-3")}
                title={sys.derived.find((x) => x.id === d.id)?.description || undefined}
              >
                <p className="font-serif text-sm font-bold text-ink-soft">{d.name}</p>
                <p className={cx("font-serif font-bold", compact ? "text-2xl" : "text-4xl", d.error && "text-madder")}>{d.value ?? "!"}</p>
                {d.error && <p className="text-xs text-madder">{d.error}</p>}
              </div>
            ))}
          </div>
          {m.applied.length > 0 && !compact && (
            <Disclosure summary={<span className="text-sm text-ink-soft">{t("What changes these numbers ({n})", { n: m.applied.length })}</span>}>
              <ul className="text-sm">
                {m.applied.map((a, i) => (
                  <li key={i}>
                    <strong>{a.source}</strong>: {effectText({ target: a.target, op: a.op, value: String(a.value) }, sys)}
                    {a.note && <span className="text-ink-soft"> ({a.note})</span>}
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
        </section>
      );
    }
    case "tracks": {
      const tracks = only(trackStates(c, sys, registry), w.ids);
      if (!tracks.length) return null;
      return (
        <section className={cx("grid gap-3", !compact && "md:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]")} aria-label={title}>
          {tracks.map((tr) => (
            <div key={tr.id} className={cx(card, tr.style === "pips" && tr.max <= 6 && "max-sm:flex max-sm:items-center max-sm:justify-between max-sm:gap-2 max-sm:py-2")}>
              <p className="flex items-baseline justify-between gap-2">
                <span className="font-serif text-xl font-bold" title={sys.tracks.find((x) => x.id === tr.id)?.description || undefined}>
                  {tr.name}
                </span>
                {!compact && sys.rests.find((r) => r.id === tr.recharge) && (
                  <span className="text-xs text-ink-soft">{t("back after: {rest}", { rest: sys.rests.find((r) => r.id === tr.recharge)!.name })}</span>
                )}
              </p>
              {tr.style === "pips" && tr.max <= 20 && tr.min === 0 ? (
                <div className="sm:mt-2">
                  <Pips
                    tone="gold"
                    max={tr.max}
                    used={tr.max - tr.current}
                    label={tr.name}
                    onSpend={() => onChange(adjustTrack(c, sys, tr.id, -1, registry))}
                    onRestore={() => onChange(adjustTrack(c, sys, tr.id, 1, registry))}
                  />
                </div>
              ) : (
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  {tr.style === "clock" && tr.max > 0 && <Clock now={tr.current} max={tr.max} />}
                  {tr.style === "bar" && (
                    <span aria-hidden className="h-3 basis-full overflow-hidden rounded-full border border-line bg-sunken">
                      <span className="block h-full rounded-full bg-indigo" style={{ width: `${tr.max > tr.min ? ((tr.current - tr.min) / (tr.max - tr.min)) * 100 : 0}%` }} />
                    </span>
                  )}
                  <Button aria-label={t("Lower {name}", { name: tr.name })} onClick={() => onChange(adjustTrack(c, sys, tr.id, -1, registry))}>
                    −
                  </Button>
                  <span className="font-serif leading-none">
                    <span className={cx("font-bold", compact ? "text-3xl" : "text-5xl", tr.current <= 0 ? "text-madder" : "text-ink")}>{tr.current}</span>
                    <span className="ml-1 text-2xl text-ink-soft">/ {tr.max}</span>
                  </span>
                  <Button aria-label={t("Raise {name}", { name: tr.name })} onClick={() => onChange(adjustTrack(c, sys, tr.id, 1, registry))}>
                    +
                  </Button>
                  {!compact && tr.max - tr.min > 20 && (
                    <input
                      aria-label={t("Set {name}", { name: tr.name })}
                      type="number"
                      min={tr.min}
                      max={tr.max}
                      className={cx(inputClass, "w-20")}
                      value={tr.current}
                      onChange={(e) => onChange(setTrack(c, sys, tr.id, Number(e.target.value) || 0, registry))}
                    />
                  )}
                </div>
              )}
              {tr.error && <p className="mt-1 text-sm text-madder">{tr.error}</p>}
            </div>
          ))}
        </section>
      );
    }
    case "rolls": {
      const specs = only(
        rollSpecs(c, sys, registry).filter((r) => !r.hidden && !r.on && (w.ids.length || !r.id.startsWith("skill_"))),
        w.ids,
      );
      if (!specs.length) return null;
      return (
        <section className={card} aria-label={title}>
          <h3 className="font-serif text-xl font-bold">{title}</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {specs.map((r) => (
              <RollButton key={r.id} {...ctx} spec={r} compact={compact} />
            ))}
          </div>
        </section>
      );
    }
    case "rests": {
      if (!sys.rests.length && !sys.tracks.length) return null;
      return (
        <section className={card} aria-label={title}>
          <h3 className="font-serif text-xl font-bold">{title}</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {sys.rests.map((r) => (
              <SystemRest key={r.id} {...ctx} rest={r} />
            ))}
            <Button
              variant="quiet"
              onClick={async () =>
                (await ask({ title: t("Recover everything?"), body: t("Every track goes back to where it starts."), action: t("Recover everything") })) &&
                onChange({ ...restoreSystem(c), play: { ...c.play, conditions: [] } })
              }
            >
              {t("Full recover")}
            </Button>
          </div>
        </section>
      );
    }
    case "skills": {
      const skills = only(sys.skills, w.ids);
      if (!skills.length) return null;
      return (
        <section className={card} aria-label={title}>
          <h3 className="font-serif text-xl font-bold">{title}</h3>
          <ul className={cx("mt-2 grid gap-x-6", !compact && "sm:grid-cols-2")}>
            {skills.map((k) => {
              const r = systemModel(c, sys, registry).vars[`rank_${k.id}`] ?? 0;
              const stat = sys.stats.find((s) => s.id === k.stat);
              const spec = sys.skillRoll ? rollSpecs(c, sys, registry).find((x) => x.id === `skill_${k.id}`) : undefined;
              return (
                <li key={k.id} className="flex items-center justify-between gap-2 border-b border-line py-1" title={k.description || undefined}>
                  <span className="min-w-0 flex-1 truncate">
                    {k.name}
                    {stat && !compact && <span className="ml-1 text-xs text-ink-soft">({stat.abbr || stat.name})</span>}
                  </span>
                  <strong>{r}</strong>
                  {spec && !spec.hidden && <RollButton {...ctx} spec={spec} compact label={t("Roll")} />}
                </li>
              );
            })}
          </ul>
        </section>
      );
    }
    case "features": {
      const slots = only(groupSlots(c, sys, registry), w.ids);
      const any = slots.some((g) => g.picked.length);
      if (!any) return null;
      return (
        <section className="flex flex-col gap-3" aria-label={title}>
          {slots.map((g) =>
            g.picked.length ? (
              <div key={g.id} className="rounded-lg border border-line bg-surface">
                <h3 className="border-b border-line px-4 py-2.5 font-serif text-xl font-bold">{g.name}</h3>
                <ul className="divide-y divide-line px-4">
                  {[...new Set(g.picked)].map((ref) => {
                    const def = registry.get(ref);
                    const times = g.picked.filter((x) => x === ref).length;
                    return (
                      <li key={ref} className="py-2">
                        <span className="font-serif text-lg font-bold">{def?.name ?? nameFromRef(ref)}</span>
                        {times > 1 && <span className="ml-1 text-ink-soft">×{times}</span>}
                        {def?.description && !compact && <p className="text-sm whitespace-pre-line text-ink-soft">{def.description}</p>}
                        <UseButton {...ctx} refId={ref} />
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null,
          )}
        </section>
      );
    }
    case "goals":
      return <GoalsWidget c={c} sys={sys} registry={registry} onChange={onChange} ids={w.ids} compact={compact} onRoll={(roll, goal) => ctx.onMove?.(roll, goal)} />;
    case "fields":
      return <FieldsWidget {...ctx} ids={w.ids} title={title} compact={compact} />;
    case "items":
      return <Inventory character={c} registry={registry} onChange={onChange} campaign={ctx.campaign} />;
    case "conditions":
      return <ConditionsWidget c={c} registry={registry} onChange={onChange} title={title} />;
    case "companions":
      return <CompanionsTab c={c} registry={registry} onChange={onChange} />;
    case "story":
      return (
        <div className="grid gap-4 md:grid-cols-2">
          {STORY_FIELDS.map(([key, label, hint]) => (
            <label key={key} className="flex flex-col gap-1">
              <span className="text-sm font-medium">{t(label)}</span>
              {!compact && <span className="text-sm text-ink-soft">{t(hint)}</span>}
              <MentionArea
                className={cx(inputClass, "font-serif")}
                rows={compact ? 2 : 4}
                value={c.story[key]}
                onChange={(e) => onChange({ ...c, story: { ...c.story, [key]: e.target.value }, updatedAt: new Date().toISOString() })}
              />
            </label>
          ))}
        </div>
      );
    case "appearance":
      return <AppearanceEditor character={c} onChange={onChange} />;
    case "text":
      return (
        <section className={card} aria-label={title}>
          {w.title && <h3 className="font-serif text-xl font-bold">{w.title}</h3>}
          <p className="whitespace-pre-line">{w.text}</p>
        </section>
      );
  }
}

/** "Use" for a feature that costs something (a ritual, a power): pays from the tracks and rolls if it says so. */
function UseButton({ c, sys, registry, onChange, onMove, refId }: Ctx & { refId: string }) {
  const info = useInfo(c, sys, registry, refId);
  if (!info) return null;
  const costText = info.costs.map((k) => `${k.amount} ${k.label ?? k.name}`).join(", ");
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="primary"
        disabled={!info.affordable}
        title={info.affordable ? undefined : t("Not enough to pay for it")}
        onClick={() => {
          try {
            const paid = payUse(c, sys, registry, refId);
            const spec = rollSpecs(paid.character, sys, registry).find((r) => r.id === paid.info.roll);
            if (spec && onMove && needsMove(spec)) {
              onChange(paid.character);
              return onMove(spec.id);
            }
            const done = paid.info.roll ? makeRoll(paid.character, sys, registry, paid.info.roll, rollDie, { dc: paid.info.dc }) : undefined;
            onChange(done?.character ?? paid.character);
            if (done) showRoll(done, registry.get(refId)?.name);
          } catch (e) {
            toast.error(e instanceof Error ? e.message : String(e));
          }
        }}
      >
        {t("Use")}
        {costText ? ` (${costText})` : ""}
      </Button>
      {info.dc !== undefined && <span className="text-xs text-ink-soft">{t("Difficulty {dc}", { dc: info.dc })}</span>}
      {info.note && <span className="text-xs text-ink-soft">{info.note}</span>}
    </div>
  );
}

/** A track drawn as a clock that fills up. */
function Clock({ now, max }: { now: number; max: number }) {
  const n = Math.min(max, 24);
  const at = (i: number) => {
    const a = (i / n) * 2 * Math.PI - Math.PI / 2;
    return `${50 + 46 * Math.cos(a)} ${50 + 46 * Math.sin(a)}`;
  };
  const filled = Math.round((now / max) * n);
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="size-16 shrink-0 stroke-ink-soft" strokeWidth={2}>
      {n === 1 ? (
        <circle cx={50} cy={50} r={46} className={filled ? "fill-indigo" : "fill-sunken"} />
      ) : (
        Array.from({ length: n }, (_, i) => <path key={i} d={`M50 50 L${at(i)} A46 46 0 ${n === 1 ? 1 : 0} 1 ${at(i + 1)} Z`} className={i < filled ? "fill-indigo" : "fill-sunken"} />)
      )}
    </svg>
  );
}

/** Shows a roll in the dice tray with what it did to the tracks; one without dice only says what changed. */
function showRoll(done: NonNullable<ReturnType<typeof makeRoll>>, name = done.spec.name) {
  const moved = changesText(done.changed);
  if (done.spec.mode === "action") toast(moved ? t("{name}: {result}", { name, result: moved }) : name);
  else rollReport(name, moved ? { ...done.report, text: `${done.report.text}. ${moved}` } : done.report, faces(done.spec));
}

/** One roll's button, with the choices it offers: advantage, and a difficulty to compare with. */
function RollButton({ c, sys, registry, onChange, onMove, spec: r, compact, label }: Ctx & { spec: ReturnType<typeof rollSpecs>[number]; compact: boolean; label?: string }) {
  const [dc, setDc] = useState("");
  const go = (adv?: "advantage" | "disadvantage") => {
    if (needsMove(r) && onMove) return onMove(r.id);
    const n = parseInt(dc, 10);
    try {
      const done = makeRoll(c, sys, registry, r.id, rollDie, { advantage: adv, ...(r.askTarget && Number.isFinite(n) ? { dc: n } : {}) });
      if (!done) return;
      if (done.changed.length) onChange(done.character);
      showRoll(done);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  const cost = r.costs.map((k) => `${k.amount} ${k.name}`).join(", ");
  return (
    <span className="inline-flex items-center gap-1">
      {r.askTarget && (
        <input
          aria-label={t("Difficulty for {name}", { name: r.name })}
          type="number"
          placeholder={t("DT")}
          title={t("Difficulty to beat (optional)")}
          className={cx(inputClass, "w-16 px-2")}
          value={dc}
          onChange={(e) => setDc(e.target.value)}
        />
      )}
      <Button size={label ? "sm" : "md"} disabled={!r.affordable} title={(r.affordable ? r.description || r.error : t("Not enough to pay for it")) || undefined} onClick={() => go()}>
        {r.mode === "action" ? <Zap aria-hidden /> : <Dices aria-hidden />} {label ?? r.name} {!compact && !label && r.text && !needsMove(r) && <span className="text-ink-soft">{r.text}</span>}
        {cost && <span className="text-ink-soft">({cost})</span>}
      </Button>
      {r.advantage === "choose" && (
        <>
          <Button size="sm" variant="quiet" aria-label={t("{name} with advantage", { name: r.name })} title={t("Roll twice, keep the better")} onClick={() => go("advantage")}>
            {t("Adv")}
          </Button>
          <Button size="sm" variant="quiet" aria-label={t("{name} with disadvantage", { name: r.name })} title={t("Roll twice, keep the worse")} onClick={() => go("disadvantage")}>
            {t("Dis")}
          </Button>
        </>
      )}
    </span>
  );
}

/** The system's own fields: text boxes, choices, tick boxes, numbers and counters. */
function FieldsWidget({ c, sys, onChange, ids, title, compact, bare }: Ctx & { ids: string[]; title: string; compact: boolean /** Its title is above it already. */; bare?: boolean }) {
  const fields = only(sys.fields, ids);
  if (!fields.length) return null;
  return (
    <section className={card} aria-label={title}>
      {!bare && <h3 className="mb-2 font-serif text-xl font-bold">{title}</h3>}
      <div className={cx("grid gap-3", !compact && "sm:grid-cols-2")}>
        {fields.map((f) => {
          const v = fieldValue(c, sys, f.id);
          const set = (x: string | number | boolean) => onChange(setField(c, sys, f.id, x));
          return (
            <label key={f.id} className={cx("flex flex-col gap-1", f.type === "longtext" && "sm:col-span-2")}>
              <span className="text-sm font-medium">{f.name}</span>
              {f.description && !compact && <span className="text-xs text-ink-soft">{f.description}</span>}
              {f.type === "text" && <input className={inputClass} value={String(v)} onChange={(e) => set(e.target.value)} />}
              {f.type === "longtext" && <textarea className={cx(inputClass, "font-serif")} rows={compact ? 2 : 4} value={String(v)} onChange={(e) => set(e.target.value)} />}
              {f.type === "choice" && <SelectBox aria-label={f.name} value={String(v)} placeholder={t("Choose…")} onValueChange={set} options={f.options.map((o) => ({ value: o, label: o }))} />}
              {f.type === "checkbox" && <input type="checkbox" className="size-5" checked={!!v} onChange={(e) => set(e.target.checked)} />}
              {f.type === "number" && <input type="number" className={cx(inputClass, "w-28")} min={f.min} max={f.max} value={Number(v)} onChange={(e) => set(Number(e.target.value))} />}
              {f.type === "counter" && (
                <span className="inline-flex items-center gap-2">
                  <Button
                    size="sm"
                    aria-label={t("Lower {name}", { name: f.name })}
                    disabled={Number(v) <= f.min}
                    onClick={(e) => {
                      e.preventDefault();
                      set(Number(v) - 1);
                    }}
                  >
                    −
                  </Button>
                  <span className="w-10 text-center font-serif text-2xl font-bold">{Number(v)}</span>
                  <Button
                    size="sm"
                    aria-label={t("Raise {name}", { name: f.name })}
                    disabled={Number(v) >= f.max}
                    onClick={(e) => {
                      e.preventDefault();
                      set(Number(v) + 1);
                    }}
                  >
                    +
                  </Button>
                  <span className="text-xs text-ink-soft">
                    {f.min}–{f.max}
                  </span>
                </span>
              )}
            </label>
          );
        })}
      </div>
    </section>
  );
}

function ConditionsWidget({ c, registry, onChange, title }: { c: Character; registry: ContentRegistry; onChange: (c: Character) => void; title: string }) {
  const list = registry.all("condition");
  return (
    <section className={card}>
      <h3 className="font-serif text-xl font-bold">{title}</h3>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {list.map((cond) => {
          const on = c.play.conditions.includes(cond.ref);
          return (
            <Chip
              key={cond.ref}
              on={on}
              title={cond.description}
              onClick={() =>
                onChange({ ...c, play: { ...c.play, conditions: on ? c.play.conditions.filter((x) => x !== cond.ref) : [...c.play.conditions, cond.ref] }, updatedAt: new Date().toISOString() })
              }
            >
              {cond.name}
            </Chip>
          );
        })}
        {list.length === 0 && <p className="text-sm text-ink-soft">{t("No conditions in the enabled packs.")}</p>}
      </div>
      {c.play.conditions.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 text-sm">
          {c.play.conditions.map((ref) => (
            <li key={ref}>
              <strong>{registry.get(ref)?.name ?? nameFromRef(ref)}.</strong> <span className="text-ink-soft">{registry.get(ref)?.description}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Building: the system's steps, in order. */
/** Making a character: one step at a time, or (`stepwise` left out) all of them under each other. */
function BuildTab({ c, sys, registry, onChange, problems, stepwise, onDone }: Ctx & { problems: string[]; stepwise?: boolean; onDone?: () => void }) {
  const all = stepsOf(sys);
  const paged = !!stepwise && all.length > 1;
  const [at, setAt] = useState(0);
  const now = Math.min(at, all.length - 1);
  const steps = paged ? [all[now]] : all;
  const last = !paged || now === all.length - 1;
  const top = useRef<HTMLDivElement>(null);
  const go = (n: number) => {
    setAt(n);
    // On a phone the button is at the end of a long step, and the next one starts above it.
    top.current?.scrollIntoView({ block: "nearest" });
  };
  return (
    <div ref={top} className="flex scroll-mt-20 flex-col gap-5">
      {paged && (
        <nav aria-label={t("Steps")} className="flex flex-wrap gap-1.5">
          {all.map((st, i) => (
            <Chip key={st.id} on={i === now} onClick={() => go(i)}>
              {i + 1}. {st.name}
            </Chip>
          ))}
        </nav>
      )}
      {last && problems.length > 0 && (
        <Note tone="warn" title={t("Still to do")}>
          <ul className="list-disc pl-5 text-sm">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Note>
      )}
      {steps.map((st, i) => (
        <div key={st.id} className="flex flex-col gap-2">
          <h3 className="flex items-baseline gap-2 font-serif text-2xl font-bold">
            {!paged && <span className="text-ink-soft">{i + 1}.</span>} {st.name}
          </h3>
          {st.description && <p className="max-w-[68ch] text-ink-soft">{st.description}</p>}
          {st.kind === "level" && <LevelStep c={c} sys={sys} onChange={onChange} />}
          {st.kind === "stats" && <StatsStep c={c} sys={sys} onChange={onChange} />}
          {st.kind === "skills" && <SkillsStep c={c} sys={sys} onChange={onChange} />}
          {st.kind === "group" && <GroupStep c={c} sys={sys} registry={registry} onChange={onChange} ids={st.ids} />}
          {st.kind === "fields" && <FieldsWidget c={c} sys={sys} registry={registry} onChange={onChange} ids={st.ids} title={st.name} compact={false} bare />}
        </div>
      ))}
      {(paged || (stepwise && !problems.length)) && (
        <div className="flex gap-2">
          {paged && now > 0 && <Button onClick={() => go(now - 1)}>{t("Back")}</Button>}
          {!last ? (
            <Button variant="primary" onClick={() => go(now + 1)}>
              {t("Next")}
            </Button>
          ) : (
            onDone &&
            !problems.length && (
              <Button variant="primary" onClick={onDone}>
                {t("Ready: let's play")}
              </Button>
            )
          )}
        </div>
      )}
    </div>
  );
}

function LevelStep({ c, sys, onChange }: { c: Character; sys: SystemEntry; onChange: (c: Character) => void }) {
  if (!sys.levels) return null;
  const fromXp = sys.levels.xp.length > 0 ? levelForXp(sys, c.xp) : undefined;
  const gains = sys.levels.gains.filter((g) => g.level <= c.sys.level);
  return (
    <section className={card}>
      <label className="flex flex-wrap items-center gap-3">
        <span className="font-medium">{t("Level")}</span>
        <input type="number" min={1} max={sys.levels.max} className={cx(inputClass, "w-24")} value={c.sys.level} onChange={(e) => onChange(setLevel(c, sys, Number(e.target.value) || 1))} />
        <span className="text-sm text-ink-soft">{t("up to {n}", { n: sys.levels.max })}</span>
        {sys.levels.display && <span className="font-medium">= {levelText(sys, c.sys.level)}</span>}
      </label>
      {fromXp !== undefined && (
        <p className="mt-2 text-sm">
          <span className="text-ink-soft">{t("Your {xp} experience points are worth level {n}.", { xp: c.xp, n: fromXp })}</span>{" "}
          {fromXp !== c.sys.level && (
            <Button size="sm" onClick={() => onChange(setLevel(c, sys, fromXp))}>
              {t("Take level {n}", { n: fromXp })}
            </Button>
          )}
        </p>
      )}
      {gains.some((g) => g.note) && (
        <ul className="mt-2 list-disc pl-5 text-sm text-ink-soft">
          {gains
            .filter((g) => g.note)
            .map((g) => (
              <li key={g.level}>
                {t("Level {n}", { n: g.level })}: {g.note}
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}

function StatsStep({ c, sys, onChange }: { c: Character; sys: SystemEntry; onChange: (c: Character) => void }) {
  if (!sys.stats.length) return null;
  const spent = statPointsSpent(c, sys);
  const budget = statBudgetFor(c, sys);
  const arrayLeft = [...sys.statArray];
  if (sys.statMethod === "array")
    for (const s of sys.stats) {
      const i = arrayLeft.indexOf(statValue(c, sys, s.id));
      if (i >= 0) arrayLeft.splice(i, 1);
    }
  return (
    <section className={card}>
      <p className="text-sm text-ink-soft">
        {sys.statMethod === "roll"
          ? t("Roll {dice} for each stat.", { dice: sys.statDice || "3d6" })
          : sys.statMethod === "pool" && budget > 0
            ? t("Spend {n} points. {left} left.", { n: budget, left: budget - spent })
            : sys.statMethod === "array" && sys.statArray.length
              ? t("Assign these values, one to each stat: {values}", { values: sys.statArray.join(", ") })
              : t("Set each stat as your table agrees.")}
      </p>
      {sys.statMethod === "roll" && (
        <Button className="mt-2" onClick={() => onChange(rollStats(c, sys, rollDie))}>
          <Dices aria-hidden /> {t("Roll all of them")}
        </Button>
      )}
      <ul className="mt-2 flex flex-col gap-2">
        {sys.stats.map((s) => {
          const v = statValue(c, sys, s.id);
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-3">
              <span className="w-32 font-medium" title={s.description || undefined}>
                {s.name}
              </span>
              {sys.statMethod === "array" && sys.statArray.length ? (
                <SelectBox
                  size="sm"
                  className="w-24"
                  aria-label={s.name}
                  value={String(v)}
                  onValueChange={(x) => onChange(setStat(c, sys, s.id, Number(x)))}
                  options={[...new Set([...arrayLeft, v])].sort((a, b) => b - a).map((n) => ({ value: String(n), label: String(n) }))}
                />
              ) : (
                <>
                  <Button size="sm" aria-label={t("Lower {name}", { name: s.name })} disabled={v <= s.min} onClick={() => onChange(setStat(c, sys, s.id, v - 1))}>
                    −
                  </Button>
                  <span className="w-8 text-center font-serif text-xl font-bold">{v}</span>
                  <Button
                    size="sm"
                    aria-label={t("Raise {name}", { name: s.name })}
                    disabled={v >= s.max || (sys.statMethod === "pool" && budget > 0 && spent >= budget)}
                    onClick={() => onChange(setStat(c, sys, s.id, v + 1))}
                  >
                    +
                  </Button>
                  <span className="text-xs text-ink-soft">
                    {s.min}–{s.max}
                  </span>
                </>
              )}
              {sys.statMethod === "roll" && (
                <Button size="sm" variant="quiet" aria-label={t("Roll {name}", { name: s.name })} onClick={() => onChange(rollStats(c, sys, rollDie, s.id))}>
                  <Dices aria-hidden />
                </Button>
              )}
              {s.description && <span className="text-sm text-ink-soft">{s.description}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function SkillsStep({ c, sys, onChange }: { c: Character; sys: SystemEntry; onChange: (c: Character) => void }) {
  if (!sys.skills.length) return null;
  const budget = rankBudgetFor(c, sys);
  return (
    <section className={card}>
      <p className="text-sm text-ink-soft">
        {budget > 0
          ? t("Spend {n} ranks, at most {max} in one skill. {left} left.", { n: budget, max: sys.skillRanks.max, left: budget - rankPointsSpent(c, sys) })
          : t("At most {max} ranks in a skill.", { max: sys.skillRanks.max })}
      </p>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {sys.skills.map((k) => {
          const r = c.sys.ranks[k.id] ?? 0;
          const stat = sys.stats.find((s) => s.id === k.stat);
          return (
            <li key={k.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate" title={k.description || undefined}>
                {k.name}
                {stat && <span className="ml-1 text-xs text-ink-soft">({stat.abbr || stat.name})</span>}
              </span>
              <Button size="sm" aria-label={t("Lower {name}", { name: k.name })} disabled={r <= 0} onClick={() => onChange(setRank(c, sys, k.id, r - 1))}>
                −
              </Button>
              <span className="w-6 text-center font-bold">{r}</span>
              <Button
                size="sm"
                aria-label={t("Raise {name}", { name: k.name })}
                disabled={r >= sys.skillRanks.max || (budget > 0 && rankPointsSpent(c, sys) >= budget)}
                onClick={() => onChange(setRank(c, sys, k.id, r + 1))}
              >
                +
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** More options than this are searched and read one by one, in the same list as species and spells. */
const MANY = 8;

/** A long list to pick several from: what's taken, then those that can still be. */
function ManyOptions({ c, sys, registry, onChange, slot: g }: Pick<Ctx, "c" | "sys" | "registry" | "onChange"> & { slot: ReturnType<typeof groupSlots>[number] }) {
  const left = g.count - g.used;
  const price = (o: (typeof g.options)[number]) => (g.flat ? 1 : (o.systemCost ?? 1));
  const open = g.options.filter((o) => !g.locked.includes(o.ref) && (o.repeatable || !g.picked.includes(o.ref)) && (price(o) <= 0 || price(o) <= left));
  return (
    <div className="mt-2 flex flex-col gap-3">
      {g.picked.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {g.picked.map((ref, i) => (
            <Taken key={`${ref}${i}`} name={registry.get(ref)?.name ?? nameFromRef(ref)} onRemove={() => onChange(dropFeature(c, g.id, ref))} />
          ))}
        </div>
      )}
      {open.length > 0 && (
        <div className="flex flex-col lg:h-80">
          <Picker
            several
            noun={g.name}
            items={open}
            registry={registry}
            meta={(e) => {
              const o = open.find((x) => x.ref === e.ref);
              return g.flat || o?.systemCost === undefined ? undefined : price(o) < 0 ? t("gives {n}", { n: -price(o) }) : t("costs {n}", { n: price(o) });
            }}
            onChoose={(ref) => {
              try {
                onChange(pickFeature(c, sys, registry, g.id, ref));
              } catch (e) {
                toast.error(e instanceof Error ? e.message : String(e));
              }
            }}
          />
        </div>
      )}
    </div>
  );
}

function GroupStep({ c, sys, registry, onChange, ids }: { c: Character; sys: SystemEntry; registry: ContentRegistry; onChange: (c: Character) => void; ids: string[] }) {
  const slots = groupSlots(c, sys, registry).filter((g) => !ids.length || ids.includes(g.id));
  return (
    <>
      {slots.map((g) => (
        <section key={g.id} className={card}>
          <h4 className="flex items-baseline gap-3 font-serif text-lg font-bold">
            {g.name}{" "}
            <Badge tone={g.used === g.count ? "official" : "neutral"}>
              {g.used} / {g.count}
            </Badge>
          </h4>
          {g.description && <p className="text-sm text-ink-soft">{g.description}</p>}
          {g.options.length > MANY ? (
            <ManyOptions c={c} sys={sys} registry={registry} onChange={onChange} slot={g} />
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {g.options.map((o) => {
                const times = g.picked.filter((x) => x === o.ref).length;
                const on = times > 0;
                const price = g.flat ? 1 : (o.systemCost ?? 1);
                const locked = g.locked.includes(o.ref);
                return (
                  <li key={o.ref} className={cx("flex flex-wrap items-start gap-3 rounded-md border p-3", on ? "border-indigo bg-indigo-wash/40" : "border-line")}>
                    <span className="min-w-0 flex-1 basis-44">
                      <span className="block font-serif text-lg font-bold">
                        {o.name}
                        {times > 1 && <span className="ml-1 text-ink-soft">×{times}</span>}
                        {!g.flat && o.systemCost !== undefined && (
                          <span className="ml-2 font-sans text-sm font-medium text-gold">{price < 0 ? t("gives {n}", { n: -price }) : t("costs {n}", { n: price })}</span>
                        )}
                      </span>
                      {(o.prerequisite || locked) && (
                        <span className={cx("block text-sm", locked ? "text-madder" : "text-ink-soft")}>{t("Needs: {what}", { what: o.prerequisite || o.systemRequires || "" })}</span>
                      )}
                      <span className="block text-sm whitespace-pre-line text-ink-soft">{o.description}</span>
                      {o.systemEffects?.length > 0 && <span className="mt-1 block text-xs text-indigo">{o.systemEffects.map((e) => effectText(e, sys)).join(", ")}</span>}
                    </span>
                    {on && (
                      <Button size="sm" onClick={() => onChange(dropFeature(c, g.id, o.ref))}>
                        {t("Remove")}
                      </Button>
                    )}
                    {(!on || o.repeatable) && (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={locked || (price > 0 && g.used + price > g.count)}
                        onClick={() => {
                          try {
                            onChange(pickFeature(c, sys, registry, g.id, o.ref));
                          } catch {
                            /* full */
                          }
                        }}
                      >
                        {t("Choose")}
                      </Button>
                    )}
                  </li>
                );
              })}
              {g.options.length === 0 && <li className="text-sm text-ink-soft">{t("No options in the enabled packs yet.")}</li>}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}
