/**
 * Who can see something: a small button showing the current rule (an eye, a lock…) that opens the
 * editor. Used for world entries, each of their fields, and map pins.
 */
import type { ReactNode } from "react";
import { Eye, EyeOff, Link2, Hourglass, Trash2, Users } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Condition, FieldReveal, Flag, LoreEntry, RoleDef } from "../../core/lore";
import { cx, inputClass, SelectBox } from "../kit";
import { t, tn } from "@/i18n";

export interface RevealOptions {
  characters: { id: string; name: string }[];
  flags: Flag[];
  roles: RoleDef[];
  entries: LoreEntry[];
}

const MODES = ["hidden", "everyone", "characters", "when"] as const;

function summary(r: FieldReveal): { icon: ReactNode; text: string; tone: string } {
  switch (r.mode) {
    case "inherit":
      return { icon: <Link2 className="size-3.5" />, text: t("Like the entry"), tone: "border-line text-ink-soft" };
    case "hidden":
      return { icon: <EyeOff className="size-3.5" />, text: t("Hidden"), tone: "border-line text-ink-soft" };
    case "everyone":
      return { icon: <Eye className="size-3.5" />, text: t("Revealed"), tone: "border-indigo/60 bg-indigo-wash text-indigo" };
    case "characters":
      return { icon: <Users className="size-3.5" />, text: tn(r.ids.length, "{n} character", "{n} characters"), tone: "border-gold/60 bg-gold-wash text-ink" };
    case "when":
      return { icon: <Hourglass className="size-3.5" />, text: t("When…"), tone: "border-gold/60 bg-gold-wash text-ink" };
  }
}

function ConditionRow({ c, opts, onChange, onRemove }: { c: Condition; opts: RevealOptions; onChange: (c: Condition) => void; onRemove: () => void }) {
  let body: ReactNode = null;
  if (c.kind === "flag")
    body = (
      <SelectBox
        className="min-w-0 flex-1"
        aria-label={t("Story milestone")}
        value={c.flagId}
        onValueChange={(flagId) => onChange({ ...c, flagId })}
        options={opts.flags.map((f) => ({ value: f.id, label: f.name || t("Unnamed milestone") }))}
      />
    );
  if (c.kind === "entry")
    body = (
      <SelectBox
        className="min-w-0 flex-1"
        aria-label={t("Entry")}
        value={c.entryId}
        onValueChange={(entryId) => onChange({ ...c, entryId })}
        options={opts.entries.map((e) => ({ value: e.id, label: e.name || t("Untitled") }))}
      />
    );
  if (c.kind === "level" || c.kind === "session")
    body = (
      <input
        type="number"
        min={1}
        className={cx(inputClass, "w-24")}
        aria-label={c.kind === "level" ? t("Level") : t("Session")}
        value={c.min}
        onChange={(e) => onChange({ ...c, min: Math.max(1, Number(e.target.value) || 1) })}
      />
    );
  if (c.kind === "role") {
    const role = opts.roles.find((r) => r.id === c.roleId);
    body = (
      <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
        <SelectBox
          className="w-auto"
          aria-label={t("Role")}
          value={c.roleId}
          onValueChange={(roleId) => onChange({ ...c, roleId })}
          options={opts.roles.map((r) => ({ value: r.id, label: r.name }))}
        />
        {role?.options.length ? (
          <SelectBox className="w-auto" aria-label={t("Value")} value={c.value} onValueChange={(value) => onChange({ ...c, value })} options={role.options.map((o) => ({ value: o, label: o }))} />
        ) : (
          <input className={cx(inputClass, "w-36")} aria-label={t("Value")} value={c.value} onChange={(e) => onChange({ ...c, value: e.target.value })} />
        )}
      </div>
    );
  }
  const label = { flag: t("Milestone reached"), entry: t("Entry is revealed"), level: t("Character level at least"), session: t("From session"), role: t("Character has") }[c.kind];
  return (
    <li className="flex flex-col gap-1 rounded-md border border-line p-2">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-sm font-medium">{label}</span>
        <button type="button" aria-label={t("Remove condition")} onClick={onRemove} className="grid size-6 place-items-center rounded text-ink-soft hover:bg-sunken">
          <Trash2 className="size-3.5" />
        </button>
      </div>
      {body}
    </li>
  );
}

export function RevealControl({ value, onChange, opts, inherit, compact }: { value: FieldReveal; onChange: (r: FieldReveal) => void; opts: RevealOptions; inherit?: boolean; compact?: boolean }) {
  const s = summary(value);
  const modes = [...(inherit ? (["inherit"] as const) : []), ...MODES];
  const modeName = (m: FieldReveal["mode"]) => ({ inherit: t("Like the entry"), hidden: t("Hidden"), everyone: t("Everyone"), characters: t("Some characters"), when: t("When…") })[m];
  const add = (kind: Condition["kind"]) => {
    if (value.mode !== "when") return;
    const c: Condition =
      kind === "flag"
        ? { kind, flagId: opts.flags[0]?.id ?? "" }
        : kind === "entry"
          ? { kind, entryId: opts.entries[0]?.id ?? "" }
          : kind === "role"
            ? { kind, roleId: opts.roles[0]?.id ?? "", value: opts.roles[0]?.options[0] ?? "" }
            : { kind, min: 1 };
    onChange({ ...value, all: [...value.all, c] });
  };
  const quickHidden = value.mode === "hidden";
  return (
    <div className="flex items-center gap-1">
      {/* The quick switch: hide or show in one click. */}
      <button
        type="button"
        aria-pressed={!quickHidden}
        title={quickHidden ? t("Hidden from players: click to reveal") : t("Click to hide from players")}
        onClick={() => onChange(quickHidden ? (inherit ? { mode: "inherit" } : { mode: "everyone" }) : { mode: "hidden" })}
        className={cx("grid size-7 shrink-0 place-items-center rounded-md border", quickHidden ? "border-line text-ink-soft hover:bg-sunken" : "border-indigo/60 bg-indigo-wash text-indigo")}
      >
        {quickHidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className={cx("inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium whitespace-nowrap", s.tone)} title={t("Who can see this")}>
            {s.icon} {!compact && s.text}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="flex w-80 flex-col gap-3">
          <p className="text-sm font-semibold">{t("Who can see this")}</p>
          <div className="flex flex-wrap gap-1">
            {modes.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={value.mode === m}
                onClick={() =>
                  onChange(m === "characters" ? { mode: m, ids: value.mode === "characters" ? value.ids : [] } : m === "when" ? { mode: m, all: value.mode === "when" ? value.all : [] } : { mode: m })
                }
                className={cx("rounded-md border px-2 py-1 text-xs", value.mode === m ? "border-indigo bg-indigo text-on-indigo" : "border-line hover:bg-sunken")}
              >
                {modeName(m)}
              </button>
            ))}
          </div>
          {value.mode === "characters" &&
            (opts.characters.length ? (
              <ul className="flex flex-col gap-1">
                {opts.characters.map((ch) => (
                  <li key={ch.id}>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={value.ids.includes(ch.id)}
                        onChange={() => onChange({ ...value, ids: value.ids.includes(ch.id) ? value.ids.filter((x) => x !== ch.id) : [...value.ids, ch.id] })}
                      />
                      {ch.name}
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-soft">{t("No characters in the party yet.")}</p>
            ))}
          {value.mode === "when" && (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-ink-soft">{t("Revealed once all of these are true. Character conditions must be true for the same character.")}</p>
              <ul className="flex flex-col gap-1.5">
                {value.all.map((c, i) => (
                  <ConditionRow
                    key={i}
                    c={c}
                    opts={opts}
                    onChange={(n) => onChange({ ...value, all: value.all.map((x, j) => (j === i ? n : x)) })}
                    onRemove={() => onChange({ ...value, all: value.all.filter((_, j) => j !== i) })}
                  />
                ))}
              </ul>
              <SelectBox
                aria-label={t("Add a condition")}
                placeholder={t("Add a condition…")}
                value=""
                onValueChange={(k) => add(k as Condition["kind"])}
                options={[
                  { value: "flag", label: t("A milestone is reached"), disabled: !opts.flags.length },
                  { value: "session", label: t("From a session number") },
                  { value: "role", label: t("A character has a role"), disabled: !opts.roles.length },
                  { value: "level", label: t("A character reaches a level") },
                  { value: "entry", label: t("Another entry is revealed"), disabled: !opts.entries.length },
                ]}
              />
            </div>
          )}
          {value.mode === "hidden" && <p className="text-xs text-ink-soft">{t("Only you see it. It isn't sent to players at all.")}</p>}
          {value.mode === "everyone" && <p className="text-xs text-ink-soft">{t("Every player in the campaign sees it.")}</p>}
          {value.mode === "inherit" && <p className="text-xs text-ink-soft">{t("Shown whenever the entry itself is shown.")}</p>}
        </PopoverContent>
      </Popover>
    </div>
  );
}
