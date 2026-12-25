/** A campaign's rules on single entries: what players may not choose, and what they must (core/contentRules.ts). */
import { useMemo, useState } from "react";
import { Ban, Check, Plus, Undo2, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { list, msg, t } from "@/i18n";
import { txName } from "@/i18n/content";
import type { Campaign } from "../core/campaign";
import { REQUIRABLE_KINDS, RULED_KINDS, ruleBreaks, ruleFor, type ContentRule, type ContentRules, type RuledKind } from "../core/contentRules";
import { ruleBreakText } from "../core/mixing";
import type { ContentRegistry } from "../core/registry";
import { Button, Chip, cx, inputClass, Paged, SelectBox } from "./kit";
import { KIND_NAMES } from "./EntityDetail";

const RULE_NAMES = { banned: msg("Not allowed"), required: msg("Required") } as const;
const RULES = ["banned", "required"] as const;

const nameOf = (ref: string, r: ContentRule, registry: ContentRegistry) => {
  const e = registry.get(ref);
  return e ? txName(e) : r.name;
};

/** The entries with one rule, by kind and then name. */
function sorted(rules: ContentRules, rule: ContentRule["rule"], registry: ContentRegistry) {
  return Object.entries(rules)
    .filter(([, r]) => r.rule === rule)
    .map(([ref, r]) => ({ ref, kind: r.kind, name: nameOf(ref, r, registry) }))
    .sort((a, b) => RULED_KINDS.indexOf(a.kind) - RULED_KINDS.indexOf(b.kind) || a.name.localeCompare(b.name));
}

/** For players: "Not allowed: Artificer, Lucky". Nothing when the campaign has no such rules. */
export function contentRulesText(rules: ContentRules, registry: ContentRegistry): { rule: ContentRule["rule"]; title: string; names: string }[] {
  return RULES.flatMap((rule) => {
    const rows = sorted(rules, rule, registry);
    return rows.length ? [{ rule, title: t(RULE_NAMES[rule]), names: list(rows.map((r) => r.name)) }] : [];
  });
}

export function ContentRulesEditor({ rules, registry, onChange }: { rules: ContentRules; registry: ContentRegistry; onChange: (r: ContentRules) => void }) {
  const [open, setOpen] = useState(false);
  const remove = (ref: string) => {
    const { [ref]: _, ...rest } = rules;
    onChange(rest);
  };
  return (
    <div className="flex flex-col gap-2">
      <h4 className="font-medium">{t("Forbidden and required")}</h4>
      <p className="max-w-[68ch] text-sm text-ink-soft max-md:hidden">{t("Forbid or require single classes, subclasses, species, feats, spells and more, from any allowed book.")}</p>
      {RULES.map((rule) => {
        const rows = sorted(rules, rule, registry);
        if (!rows.length) return null;
        return (
          <div key={rule} className="flex flex-col gap-1">
            <h5 className="text-sm text-ink-soft">{t(RULE_NAMES[rule])}</h5>
            <Paged items={rows} size={24}>
              {(shown) => (
                <ul aria-label={t(RULE_NAMES[rule])} className="flex flex-wrap gap-1.5">
                  {shown.map((r) => (
                    <li key={r.ref} className={cx("flex h-8 max-w-full items-center gap-1 rounded-full border pl-3 text-sm", rule === "banned" ? "border-madder/50" : "border-moss/60")}>
                      <span className="truncate font-medium">{r.name}</span>
                      <span className="shrink-0 text-ink-soft">{t(KIND_NAMES[r.kind])}</span>
                      <button
                        type="button"
                        aria-label={t("Remove the rule for {name}", { name: r.name })}
                        className="grid size-8 shrink-0 place-items-center rounded-full text-ink-soft hover:text-ink"
                        onClick={() => remove(r.ref)}
                      >
                        <X className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Paged>
          </div>
        );
      })}
      <Button className="self-start" onClick={() => setOpen(true)}>
        <Plus /> {t("Forbid or require something")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">{t("Forbidden and required")}</DialogTitle>
            <DialogDescription>{t("When several of a kind are required, players choose one of them.")}</DialogDescription>
          </DialogHeader>
          <RulePicker rules={rules} registry={registry} onChange={onChange} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RulePicker({ rules, registry, onChange }: { rules: ContentRules; registry: ContentRegistry; onChange: (r: ContentRules) => void }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<RuledKind | "all">("all");
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (kind === "all" ? RULED_KINDS : [kind]).flatMap((k) =>
      registry
        .all(k)
        .filter((e) => !q || e.name.toLowerCase().includes(q) || txName(e).toLowerCase().includes(q))
        .sort((a, b) => txName(a).localeCompare(txName(b))),
    );
  }, [query, kind, registry]);
  const present = useMemo(() => RULED_KINDS.filter((k) => registry.all(k).length > 0), [registry]);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <input className={cx(inputClass, "min-w-40 flex-1")} aria-label={t("Search")} placeholder={t("Search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        <SelectBox
          className="w-auto min-w-36"
          aria-label={t("Kind")}
          value={kind}
          onValueChange={(v) => setKind(v as RuledKind | "all")}
          options={[{ value: "all", label: t("Everything") }, ...present.map((k) => ({ value: k, label: t(KIND_NAMES[k]) }))]}
        />
      </div>
      {found.length === 0 && <p className="text-ink-soft">{t("Nothing matches.")}</p>}
      <Paged items={found} size={6} pageKey={`${kind}|${query}`}>
        {(shown) => (
          <ul className="divide-y divide-line rounded-md border border-line">
            {shown.map((e) => (
              <li key={e.ref} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block font-medium">{txName(e)}</span>
                  <span className="block text-sm text-ink-soft">
                    {t(KIND_NAMES[e.kind])}, {registry.packName(e.packId)}
                  </span>
                </span>
                <span role="group" aria-label={txName(e)} className="flex gap-1.5">
                  {RULES.filter((r) => r === "banned" || REQUIRABLE_KINDS.includes(e.kind as RuledKind)).map((r) => {
                    const on = rules[e.ref]?.rule === r;
                    return (
                      <Chip
                        key={r}
                        on={on}
                        onClick={() => {
                          const { [e.ref]: _, ...rest } = rules;
                          const next = on ? undefined : ruleFor(e, r);
                          onChange(next ? { ...rest, [e.ref]: next } : rest);
                        }}
                      >
                        {r === "banned" ? <Ban className="size-3.5" /> : <Check className="size-3.5" />} {t(RULE_NAMES[r])}
                      </Chip>
                    );
                  })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Paged>
    </div>
  );
}

/** The GM's review of party members that go against the campaign's rules: an exception for one, or not. */
export function RuleBreakReview({ campaign: c, registry, onSave }: { campaign: Campaign; registry: ContentRegistry; onSave: (c: Campaign) => void }) {
  const rows = c.party.flatMap((m) => ruleBreaks(m, registry, c).map((b) => ({ m, b })));
  if (!rows.length) return null;
  const decide = (characterId: string, key: string, allow: boolean) => {
    const { [key]: _, ...rest } = c.mixes[characterId] ?? {};
    onSave({ ...c, mixes: { ...c.mixes, [characterId]: allow ? { ...rest, [key]: "approved" } : rest } });
  };
  return (
    <section className="flex flex-col gap-2">
      <h4 className="font-serif text-lg font-bold">{t("Against the campaign's rules")}</h4>
      <p className="max-w-[68ch] text-sm text-ink-soft">{t("These players have to choose something else, unless you make an exception.")}</p>
      <ul className="flex flex-col gap-1.5">
        {rows.map(({ m, b }) => (
          <li key={`${m.id}-${b.key}`} className={cx("flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2", b.excepted ? "border-line" : "border-gold/60 bg-gold-wash/40")}>
            <span className="font-semibold">{m.name}</span>
            <span className="min-w-0 flex-1 basis-32">{b.why === "entry" ? b.names[0] : ruleBreakText(b)}</span>
            {b.excepted && <span className="text-sm font-medium text-indigo">{t("Exception made")}</span>}
            <Button size="sm" variant={b.excepted ? "secondary" : "primary"} onClick={() => decide(m.id, b.key, !b.excepted)}>
              {b.excepted ? <Undo2 /> : <Check />} {b.excepted ? t("Take back") : t("Make an exception")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
