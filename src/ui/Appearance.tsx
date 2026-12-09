/**
 * How a character looks: a portrait and fields the player chooses (age, height, eyes, a scar…),
 * plus a free description. The portrait replaces the generated sigil wherever the character shows.
 */
import { ImagePlus, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Character } from "../core/character";
import { Button, cx, inputClass } from "./kit";
import { shrinkImage } from "./image";
import { t } from "@/i18n";

const id = () => crypto.randomUUID().slice(0, 8);

/** Suggestions only, in the player's language: every field can be renamed or removed. */
const suggested = () => [t("Age"), t("Height"), t("Weight"), t("Eyes"), t("Hair"), t("Skin"), t("Distinguishing marks")];

export function AppearanceEditor({ character: c, onChange }: { character: Character; onChange: (c: Character) => void }) {
  const a = c.appearance;
  const set = (patch: Partial<Character["appearance"]>) => onChange({ ...c, appearance: { ...a, ...patch }, updatedAt: new Date().toISOString() });
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-5">
        <div className="flex flex-col items-center gap-2">
          {a.portrait ? (
            <img src={a.portrait} alt={t("Portrait of {name}", { name: c.name })} className="size-40 rounded-xl border border-line object-cover shadow-xs" />
          ) : (
            <div className="grid size-40 place-items-center rounded-xl border border-dashed border-line text-center text-sm text-ink-soft">{t("No portrait yet")}</div>
          )}
          <div className="flex gap-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-sm font-medium hover:bg-sunken">
              <ImagePlus className="size-4" /> {a.portrait ? t("Change") : t("Add a portrait")}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  try {
                    set({ portrait: await shrinkImage(f, 512, 0.85) });
                  } catch {
                    toast.error(t("Couldn't read that picture."));
                  }
                }}
              />
            </label>
            {a.portrait && (
              <Button size="sm" aria-label={t("Remove portrait")} onClick={() => set({ portrait: undefined })}>
                <Trash2 />
              </Button>
            )}
          </div>
        </div>
        <div className="flex min-w-[16rem] flex-1 flex-col gap-2">
          {a.fields.length === 0 ? (
            <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-line p-3">
              <p className="text-sm text-ink-soft">{t("Describe what others notice: add your own details, or start from common ones.")}</p>
              <Button size="sm" onClick={() => set({ fields: suggested().map((label) => ({ id: id(), label, value: "" })) })}>
                <Sparkles /> {t("Add common details")}
              </Button>
            </div>
          ) : (
            <ul className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2">
              {a.fields.map((f) => (
                <li key={f.id} className="flex min-w-0 flex-col gap-0.5">
                  <div className="flex items-center gap-1">
                    <input
                      className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 text-sm font-medium text-ink-soft hover:border-line focus:border-indigo focus:outline-none"
                      aria-label={t("Detail name")}
                      value={f.label}
                      onChange={(e) => set({ fields: a.fields.map((x) => (x.id === f.id ? { ...x, label: e.target.value } : x)) })}
                    />
                    <button
                      type="button"
                      aria-label={t("Remove detail")}
                      onClick={() => set({ fields: a.fields.filter((x) => x.id !== f.id) })}
                      className="grid size-6 shrink-0 place-items-center rounded text-ink-soft hover:bg-sunken"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                  <input
                    className={cx(inputClass, "h-9")}
                    aria-label={f.label}
                    value={f.value}
                    onChange={(e) => set({ fields: a.fields.map((x) => (x.id === f.id ? { ...x, value: e.target.value } : x)) })}
                  />
                </li>
              ))}
            </ul>
          )}
          <Button size="sm" className="w-fit" onClick={() => set({ fields: [...a.fields, { id: id(), label: t("New detail"), value: "" }] })}>
            <Plus /> {t("Add a detail")}
          </Button>
        </div>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t("Description")}</span>
        <span className="text-sm text-ink-soft">{t("Clothes, posture, voice: whatever someone meeting them would notice.")}</span>
        <textarea rows={4} className={cx(inputClass, "font-serif")} value={a.description} onChange={(e) => set({ description: e.target.value })} />
      </label>
    </div>
  );
}

/** Read-only: for the GM's character pop-up and anywhere else a character is shown. */
export function AppearanceView({ character: c }: { character: Character }) {
  const a = c.appearance;
  const fields = a.fields.filter((f) => f.value.trim());
  if (!a.portrait && !fields.length && !a.description.trim()) return null;
  return (
    <div className="flex flex-wrap items-start gap-4">
      {a.portrait && <img src={a.portrait} alt={t("Portrait of {name}", { name: c.name })} className="size-36 rounded-xl border border-line object-cover" />}
      <div className="flex min-w-[14rem] flex-1 flex-col gap-2">
        {fields.length > 0 && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            {fields.map((f) => (
              <div key={f.id} className="contents">
                <dt className="text-sm text-ink-soft">{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {a.description.trim() && <p className="font-serif whitespace-pre-line">{a.description}</p>}
      </div>
    </div>
  );
}
