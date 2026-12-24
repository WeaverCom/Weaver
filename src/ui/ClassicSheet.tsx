import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { SheetModel } from "../core/sheet";
import { t } from "@/i18n";
import { txPart } from "@/i18n/content";
import { PrintFrame } from "./PrintFrame";

const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/**
 * A traditional paper layout: abilities on the left, combat in the middle, features and story on the
 * right, spells and the long feature text on the next page.
 * It only exists while printing.
 */
export function ClassicSheet({ model: m, featureText = "full", onDone }: { model: SheetModel; featureText?: "full" | "names"; onDone: () => void }) {
  useEffect(() => {
    document.body.classList.add("printing-classic");
    const done = () => {
      document.body.classList.remove("printing-classic");
      onDone();
    };
    window.addEventListener("afterprint", done, { once: true });
    const id = window.setTimeout(() => window.print(), 80);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("afterprint", done);
      document.body.classList.remove("printing-classic");
    };
  }, [onDone]);

  const h = m.header;
  const box = "border border-black p-1.5";
  const label = "text-[8pt] font-bold uppercase tracking-wide";
  return createPortal(
    <div className="classic-sheet font-serif text-[9pt] leading-tight">
      <PrintFrame>
        <header className="mb-2 grid grid-cols-[1.4fr_2fr] items-end gap-3 border-b-2 border-black pb-2">
          <div className={box}>
            <p className="text-2xl font-bold">{h.name}</p>
            <p className={label}>{t("Character name")}</p>
          </div>
          <div className="grid grid-cols-3 gap-x-3 gap-y-1">
            {(
              [
                [t("Class & level"), h.classes.map((c) => `${c.name} ${c.level}${c.subclass ? ` (${c.subclass})` : ""}`).join(" / ") || "—"],
                [t("Background"), h.background ?? "—"],
                [t("Species"), [h.species, h.lineage].filter(Boolean).join(", ") || "—"],
                [t("Alignment"), m.story.alignment ? t(m.story.alignment) : "—"],
                [t("Level"), String(h.level)],
                [t("Proficiency bonus"), sign(h.proficiencyBonus)],
              ] as [string, string][]
            ).map(([k, v]) => (
              <div key={k} className="border-b border-black">
                <p>{v}</p>
                <p className={label}>{k}</p>
              </div>
            ))}
          </div>
        </header>

        <div className="grid grid-cols-[1fr_1.25fr_1.25fr] gap-3">
          <section className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-1.5">
              {m.abilities.map((a) => (
                <div key={a.ability} className={`${box} text-center`}>
                  <p className={label}>{t(a.name)}</p>
                  <p className="text-2xl font-bold">{sign(a.modifier)}</p>
                  <p className="mx-auto w-9 rounded-full border border-black text-[9pt]">{a.score}</p>
                </div>
              ))}
            </div>
            <div className={box}>
              <p className={label}>{t("Saving throws")}</p>
              {m.abilities.map((a) => (
                <p key={a.ability}>
                  {a.saveProficient ? "●" : "○"} {sign(a.save)} {t(a.name)}
                </p>
              ))}
            </div>
            <div className={box}>
              <p className={label}>{t("Skills")}</p>
              {m.skills.map((s) => (
                <p key={s.skill}>
                  {s.expertise ? "◉" : s.proficient ? "●" : "○"} {sign(s.modifier)} {t(s.skill)}
                </p>
              ))}
            </div>
            <div className={box}>
              <p className="text-lg font-bold">{m.combat.passivePerception}</p>
              <p className={label}>{t("Passive Perception")}</p>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <div className="grid grid-cols-3 gap-1.5 text-center">
              {(
                [
                  [t("Armor Class"), String(m.combat.ac)],
                  [t("Initiative"), sign(m.combat.initiative)],
                  [t("Speed"), t("{n} ft", { n: m.combat.speed })],
                ] as [string, string][]
              ).map(([k, v]) => (
                <div key={k} className={box}>
                  <p className="text-xl font-bold">{v}</p>
                  <p className={label}>{k}</p>
                </div>
              ))}
            </div>
            <div className={box}>
              <p className={label}>{t("Hit point maximum")}</p>
              <p className="text-xl font-bold">{m.combat.maxHp}</p>
              <div className="mt-6 border-t border-black pt-0.5">
                <p className={label}>{t("Current hit points")}</p>
              </div>
              <div className="mt-6 border-t border-black pt-0.5">
                <p className={label}>{t("Temporary hit points")}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div className={box}>
                <p className="font-bold">{m.combat.hitDice.join(", ")}</p>
                <p className={label}>{t("Hit dice")}</p>
              </div>
              <div className={box}>
                <p className="h-5">○ ○ ○ &nbsp; ○ ○ ○</p>
                <p className={label}>{t("Death saves")}</p>
              </div>
            </div>
            <div className={box}>
              <p className={label}>{t("Attacks")}</p>
              {m.attacks.map((a) => (
                <p key={a.id} className="flex justify-between gap-2">
                  <span>{a.name}</span>
                  <span>
                    {sign(a.attackBonus)}, {a.damage}
                  </span>
                </p>
              ))}
              {m.attacks.length === 0 && <p>—</p>}
            </div>
            <div className={box}>
              <p className={label}>{t("Equipment")}</p>
              {m.inventory.map((i, k) => (
                <p key={k}>
                  {i.equipped ? "▪ " : ""}
                  {i.name}
                  {i.quantity > 1 ? ` × ${i.quantity}` : ""}
                </p>
              ))}
              <p className="mt-1">
                {(["pp", "gp", "ep", "sp", "cp"] as const)
                  .filter((k) => m.coins[k])
                  .map((k) => `${m.coins[k]} ${k}`)
                  .join(", ")}
              </p>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <div className={box}>
              <p className={label}>{t("Proficiencies & languages")}</p>
              {(
                [
                  [t("Armor"), m.proficiencies.armor],
                  [t("Weapons"), m.proficiencies.weapons],
                  [t("Tools"), m.proficiencies.tools],
                  [t("Languages"), m.proficiencies.languages.map((l) => txPart(l, "").name)],
                ] as [string, string[]][]
              ).map(([k, v]) => (
                <p key={k}>
                  <strong>{k}:</strong> {v.join(", ") || "—"}
                </p>
              ))}
            </div>
            <div className={box}>
              <p className={label}>{t("Features & traits")}</p>
              {m.features
                .flatMap((g) => g.items)
                .slice(0, 40)
                .map((f, k) => (
                  <p key={k}>
                    {f.name} <span className="text-[7.5pt]">({f.source})</span>
                  </p>
                ))}
            </div>
            {(m.story.personality || m.story.backstory) && (
              <div className={box}>
                <p className={label}>{t("Personality")}</p>
                <p className="whitespace-pre-line">{m.story.personality}</p>
              </div>
            )}
          </section>
        </div>

        {m.spellcasting.sources.length > 0 && (
          <section className="mt-3 break-before-page">
            <h2 className="mb-1 border-b-2 border-black text-lg font-bold">{t("Spellcasting")}</h2>
            {m.spellcasting.sources.map((s) => (
              <div key={s.ref} className="mb-2">
                <p className="font-bold">
                  {s.name}, {t("Save DC")} {s.saveDc}, {t("Spell attack")} {sign(s.attackBonus)}
                </p>
                <p>
                  <strong>{t("Cantrips")}:</strong> {s.cantripNames.join(", ") || "—"}
                </p>
                <p>
                  <strong>{t("Prepared")}:</strong> {s.preparedNames.join(", ") || "—"}
                </p>
              </div>
            ))}
            <p>
              <strong>{t("Spell slots")}:</strong>{" "}
              {m.spellcasting.slots.slots
                .map((n, i) => (n ? `${i + 1}: ${n}` : ""))
                .filter(Boolean)
                .join(", ") || "—"}
            </p>
          </section>
        )}

        {/* The first page already lists every feature by name; the full text is optional. */}
        {featureText === "full" && (
          <section className="mt-3 break-before-page">
            <h2 className="mb-1 border-b-2 border-black text-lg font-bold">{t("Features & traits")}</h2>
            {m.features.map((g) => (
              <div key={g.id} className="mb-2">
                <p className="font-bold">{g.title}</p>
                {g.items.map((f, k) => (
                  <p key={k} className="mb-1 whitespace-pre-line">
                    <strong>{f.name}.</strong> {f.description}
                  </p>
                ))}
              </div>
            ))}
          </section>
        )}
      </PrintFrame>
    </div>,
    document.body,
  );
}
