/**
 * What a character of a game system works towards (core/system.ts, `goals`): vows, journeys, fights. Each is a row of
 * boxes stitched full bit by bit, with the rolls made on it beside them.
 */
import { useId, useState } from "react";
import { Ellipsis, Plus } from "lucide-react";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { addGoal, type GoalKind, markGoal, removeGoal, rollSpecs, setGoal, type SystemEntry } from "../core/system";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ask } from "./confirm";
import { Badge, Button, cx, Disclosure, Field, inputClass, SelectBox } from "./kit";
import { t } from "@/i18n";

type Goal = Character["sys"]["goals"][number];

/** The threads of one box, in the order they're stitched. More than four ticks share these. */
const THREADS = ["M4 20 20 4", "M4 4 20 20", "M12 2.5v19", "M2.5 12h19"];

/** Boxes filled tick by tick, each tick one thread of a star stitch. */
export function StitchedBoxes({ ticks, kind, small }: { ticks: number; kind: Pick<GoalKind, "boxes" | "ticks">; small?: boolean }) {
  return (
    <span role="img" aria-label={t("{n} of {max} boxes", { n: Math.floor(ticks / kind.ticks), max: kind.boxes })} className="flex flex-wrap gap-1">
      {Array.from({ length: kind.boxes }, (_, i) => {
        const here = Math.max(0, Math.min(kind.ticks, ticks - i * kind.ticks));
        const threads = here === 0 ? 0 : Math.max(1, Math.round((here / kind.ticks) * THREADS.length));
        return (
          <svg
            key={i}
            aria-hidden
            viewBox="0 0 24 24"
            className={cx("rounded-sm border", small ? "size-5" : "size-7", here === kind.ticks ? "border-indigo bg-indigo-wash" : "border-ink/30 bg-surface")}
          >
            {THREADS.slice(0, threads).map((d) => (
              <path key={d} d={d} className="stroke-indigo" strokeWidth={2.6} strokeLinecap="round" />
            ))}
          </svg>
        );
      })}
    </span>
  );
}

export function GoalsWidget({
  c,
  sys,
  registry,
  onChange,
  ids,
  compact,
  onRoll,
}: {
  c: Character;
  sys: SystemEntry;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
  ids: string[];
  compact: boolean;
  onRoll: (roll: string, goal: string) => void;
}) {
  const kinds = sys.goals.filter((g) => !ids.length || ids.includes(g.id));
  return (
    <div className={cx("grid gap-5", kinds.length > 1 && "md:grid-cols-2", kinds.length > 2 && "xl:grid-cols-3")}>
      {kinds.map((k) => {
        const mine = c.sys.goals.filter((g) => g.kind === k.id);
        const over = mine.filter((g) => g.ended);
        return (
          <section key={k.id} aria-label={k.plural || k.name} className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-xl font-bold">{k.plural || k.name}</h3>
              <NewGoal
                kind={k}
                onAdd={(goal) => {
                  const made = addGoal(c, sys, k.id, goal);
                  onChange(made.character);
                  if (k.first) onRoll(k.first, made.id);
                }}
              />
            </div>
            {!mine.some((g) => !g.ended) && k.description && <p className="text-sm text-ink-soft">{k.description}</p>}
            {mine
              .filter((g) => !g.ended)
              .map((g) => (
                <GoalCard key={g.id} goal={g} kind={k} c={c} sys={sys} registry={registry} onChange={onChange} compact={compact} onRoll={(roll) => onRoll(roll, g.id)} />
              ))}
            {over.length > 0 && (
              <Disclosure summary={<span className="text-sm text-ink-soft">{t("Over ({n})", { n: over.length })}</span>}>
                <ul className="flex flex-col gap-1 text-sm">
                  {over.map((g) => (
                    <li key={g.id} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate">{g.name}</span>
                      <Badge>{g.ended}</Badge>
                      <GoalMenu goal={g} onReopen={() => onChange(setGoal(c, sys, g.id, { ended: undefined }))} onRemove={() => onChange(removeGoal(c, g.id))} />
                    </li>
                  ))}
                </ul>
              </Disclosure>
            )}
          </section>
        );
      })}
    </div>
  );
}

function GoalMenu({
  goal: g,
  first,
  onMark,
  onUnmark,
  onReopen,
  onRemove,
}: {
  goal: Goal;
  /** The roll that begins it, to make it again. */
  first?: { name: string; onRoll: () => void };
  onMark?: () => void;
  onUnmark?: () => void;
  onReopen?: () => void;
  onRemove: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="quiet" aria-label={t("More for {name}", { name: g.name })} className="px-2">
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {first && <DropdownMenuItem onSelect={first.onRoll}>{first.name}</DropdownMenuItem>}
        {onMark && <DropdownMenuItem onSelect={onMark}>{t("Mark progress")}</DropdownMenuItem>}
        {onUnmark && <DropdownMenuItem onSelect={onUnmark}>{t("Take a mark back")}</DropdownMenuItem>}
        {onReopen && <DropdownMenuItem onSelect={onReopen}>{t("Take it up again")}</DropdownMenuItem>}
        <DropdownMenuItem
          variant="destructive"
          onSelect={async () => {
            if (await ask({ title: t("Remove {name}?", { name: g.name }), body: t("Its progress goes with it."), action: t("Remove"), danger: true })) onRemove();
          }}
        >
          {t("Remove")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function GoalCard({
  goal: g,
  kind: k,
  c,
  sys,
  registry,
  onChange,
  compact,
  onRoll,
}: {
  goal: Goal;
  kind: GoalKind;
  c: Character;
  sys: SystemEntry;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
  compact: boolean;
  onRoll: (roll: string) => void;
}) {
  const rolls = rollSpecs(c, sys, registry, g.id).filter((r) => r.on === k.id && !r.hidden && r.id !== k.first);
  const begin = sys.rolls.find((r) => r.id === k.first);
  return (
    <article aria-label={g.name} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h4 className="font-serif text-lg leading-tight font-bold">{g.name}</h4>
          <p className="text-sm text-ink-soft">{k.ranks[g.rank - 1]?.name}</p>
        </div>
        {k.flag && (
          <button
            type="button"
            aria-pressed={g.flag}
            title={t("Click to change it")}
            onClick={() => onChange(setGoal(c, sys, g.id, { flag: !g.flag }))}
            className={cx("rounded-full border px-2.5 py-0.5 text-sm font-medium", g.flag ? "border-moss bg-moss-wash text-moss" : "border-madder bg-madder-wash text-madder")}
          >
            {g.flag ? k.flag.yes : k.flag.no}
          </button>
        )}
        <GoalMenu
          goal={g}
          first={begin && { name: begin.name, onRoll: () => onRoll(begin.id) }}
          onMark={() => onChange(markGoal(c, sys, g.id, 1))}
          onUnmark={g.ticks > 0 ? () => onChange(markGoal(c, sys, g.id, -1)) : undefined}
          onRemove={() => onChange(removeGoal(c, g.id))}
        />
      </div>
      {g.note && !compact && <p className="text-sm whitespace-pre-line text-ink-soft">{g.note}</p>}
      <StitchedBoxes ticks={g.ticks} kind={k} small={compact} />
      {rolls.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {rolls.map((r) => (
            <Button key={r.id} size="sm" disabled={!r.affordable} title={r.description || undefined} onClick={() => onRoll(r.id)}>
              {r.name}
            </Button>
          ))}
        </div>
      )}
    </article>
  );
}

/** Starting one: a name of your own, or a ready one, and how hard it is. */
function NewGoal({ kind: k, onAdd }: { kind: GoalKind; onAdd: (goal: { name: string; rank: number; note?: string }) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  // Two is a fair start on most scales; the player sees what each means.
  const usual = Math.min(2, k.ranks.length);
  const [rank, setRank] = useState(usual);
  const id = useId();
  const close = () => {
    setOpen(false);
    setName("");
    setNote("");
    setRank(usual);
  };
  if (!open)
    return (
      <Button size="sm" onClick={() => setOpen(true)} aria-label={t("New: {name}", { name: k.name })}>
        <Plus /> {t("New")}
      </Button>
    );
  return (
    <form
      aria-label={t("New: {name}", { name: k.name })}
      className="flex basis-full flex-col gap-3 rounded-lg border border-indigo/40 bg-sunken/40 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onAdd({ name: name.trim(), rank, ...(note ? { note } : {}) });
        close();
      }}
    >
      {k.examples.length > 0 && (
        <SelectBox
          aria-label={t("A ready one")}
          value=""
          placeholder={t("A ready one…")}
          onValueChange={(v) => {
            const x = k.examples[Number(v)];
            setName(x.name);
            setRank(x.rank);
            setNote(x.note);
          }}
          options={k.examples.map((x, i) => ({ value: String(i), label: `${x.name} (${k.ranks[x.rank - 1]?.name ?? ""})` }))}
        />
      )}
      <Field label={k.name}>
        <input id={id} autoFocus required maxLength={200} className={inputClass} value={name} onChange={(e) => (setName(e.target.value), setNote(""))} />
      </Field>
      <Field label={t("How hard?")} hint={k.ranks[rank - 1]?.description}>
        <SelectBox aria-label={t("How hard?")} value={String(rank)} onValueChange={(v) => setRank(Number(v))} options={k.ranks.map((r, i) => ({ value: String(i + 1), label: r.name }))} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={!name.trim()}>
          {t("Begin")}
        </Button>
        <Button variant="quiet" onClick={close}>
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}
