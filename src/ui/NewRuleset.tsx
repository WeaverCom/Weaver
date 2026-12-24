/**
 * Making a ruleset in the Workshop: a variant of one that exists, or a game system of your own from a
 * starting shape (core/rulesetMaker.ts). Asks for little: a name, and how to start.
 */
import { useState } from "react";
import { Dices, GitFork } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { idFor, idProblem, newRulesetPack, SYSTEM_PRESETS, type RulesetStart } from "../core/rulesetMaker";
import type { RulesetDef } from "../core/rulesets";
import type { Pack } from "../core/schema";
import { Button, Chip, cx, Field, inputClass, Note, SelectBox } from "./kit";
import { t } from "@/i18n";

export function NewRuleset({
  open,
  onOpenChange,
  rulesets,
  takenIds,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Rulesets a variant can build on. */
  rulesets: RulesetDef[];
  takenIds: string[];
  onCreate: (pack: Pack) => void;
}) {
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [idEdited, setIdEdited] = useState(false);
  const [how, setHow] = useState<"variant" | "system">("system");
  const [basedOn, setBasedOn] = useState(rulesets[0]?.id ?? "5e-2024");
  const [abilities, setAbilities] = useState<"" | "background" | "species">("");
  const [preset, setPreset] = useState(SYSTEM_PRESETS[0].id);
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState("");
  const finalId = idEdited ? id : name.trim() ? idFor(name, takenIds) : "";
  const idWrong = idEdited ? idProblem(finalId, takenIds) : undefined;
  const nameWrong = tried && !name.trim() ? t("Give it a name first.") : undefined;
  const card = (on: boolean) => cx("flex flex-col gap-1 rounded-lg border p-3 text-left", on ? "border-indigo bg-indigo-wash" : "border-line hover:bg-sunken");

  const create = () => {
    const start: RulesetStart = how === "variant" ? { kind: "variant", basedOn, ...(abilities ? { abilityIncreases: abilities } : {}) } : { kind: "system", preset };
    setTried(true);
    if (!name.trim() || idWrong) return;
    try {
      onCreate(newRulesetPack(finalId, name.trim(), start));
    } catch (e) {
      // Shouldn't happen; if it does, say so instead of doing nothing.
      setFailed(e instanceof Error ? e.message.slice(0, 300) : String(e));
      return;
    }
    setTried(false);
    setFailed("");
    setName("");
    setId("");
    setIdEdited(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogTitle>{t("New ruleset")}</DialogTitle>
        <DialogDescription>{t("Characters can be made with it, and anyone can write packs for it. Everything stays editable.")}</DialogDescription>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Name")} hint={nameWrong && <span className="text-madder">{nameWrong}</span>}>
            <input
              aria-label={t("Name")}
              aria-invalid={!!nameWrong}
              maxLength={120}
              className={inputClass}
              placeholder={t("Grim 5e, Starfall…")}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label={t("Id")} hint={idWrong ? <span className="text-madder">{idWrong}</span> : t("Made from the name unless you write one. It can't change later.")}>
            <input
              className={inputClass}
              aria-invalid={!!idWrong}
              value={finalId}
              onChange={(e) => {
                setIdEdited(true);
                setId(e.target.value.toLowerCase());
              }}
            />
          </Field>
        </div>

        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t("How to start")}>
          <button type="button" role="radio" aria-checked={how === "variant"} className={card(how === "variant")} onClick={() => setHow("variant")}>
            <span className="inline-flex items-center gap-2 font-semibold">
              <GitFork className="size-4" /> {t("Change a ruleset")}
            </span>
            <span className="text-sm text-ink-soft">{t("Builds on one you have: all of its packs work in yours, and you add your own.")}</span>
          </button>
          <button type="button" role="radio" aria-checked={how === "system"} className={card(how === "system")} onClick={() => setHow("system")}>
            <span className="inline-flex items-center gap-2 font-semibold">
              <Dices className="size-4" /> {t("Your own game system")}
            </span>
            <span className="text-sm text-ink-soft">{t("Your stats, dice, health, skills and sheet.")}</span>
          </button>
        </div>

        {how === "variant" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Builds on")}>
              <SelectBox value={basedOn} onValueChange={setBasedOn} options={rulesets.map((r) => ({ value: r.id, label: t(r.name) }))} />
            </Field>
            <Field label={t("Ability increases at creation")}>
              <SelectBox
                value={abilities}
                onValueChange={(v) => setAbilities(v as typeof abilities)}
                options={[
                  { value: "", label: t("Like the ruleset it builds on") },
                  { value: "background", label: t("From the background") },
                  { value: "species", label: t("From the species") },
                ]}
              />
            </Field>
          </div>
        ) : (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">{t("Start from")}</legend>
            <div className="flex flex-wrap gap-1.5">
              {SYSTEM_PRESETS.map((p) => (
                <Chip key={p.id} on={preset === p.id} onClick={() => setPreset(p.id)}>
                  {t(p.name)}
                </Chip>
              ))}
            </div>
            <p className="text-sm text-ink-soft">{t(SYSTEM_PRESETS.find((p) => p.id === preset)?.description ?? "")}</p>
          </fieldset>
        )}

        {failed && (
          <Note tone="error" title={t("It couldn't be made")}>
            {failed}
          </Note>
        )}
        <div className="flex justify-end">
          <Button variant="primary" onClick={create}>
            {t("Create ruleset")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
