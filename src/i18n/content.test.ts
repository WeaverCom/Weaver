import { afterEach, describe, expect, it } from "vitest";
import type { IndexedEntity } from "../core/registry";
import { batches, parseReply, toTranslation } from "../agent/translate";
import { setLocale } from "./index";
import { entryHash, isFullyTranslated, isTranslated, setContentTranslations, sourceOf, tx, txPart } from "./content";

const dwarf = {
  kind: "species",
  id: "dwarf",
  ref: "srd-5-2:dwarf",
  packId: "srd-5-2",
  name: "Dwarf",
  summary: "Sturdy, stubborn folk shaped by stone. Very hard to kill, resistant to poison, and good at seeing in the dark.",
  description: "Dwarves were raised from the earth.",
  traits: [{ name: "Dwarven Toughness", description: "Your hit point maximum increases by 1." }],
  variants: [],
} as unknown as IndexedEntity;

// Tests run without a browser: switching language only needs the in-memory state.
const use = (l: "en" | "pt") => {
  globalThis.document ??= { documentElement: {} } as Document;
  globalThis.localStorage ??= { setItem() {}, getItem: () => null, removeItem() {} } as unknown as Storage;
  return setLocale(l);
};

afterEach(async () => {
  setContentTranslations([]);
  await use("en");
});

describe("pack content translations", () => {
  it("leaves English alone", async () => {
    await use("en");
    expect(tx(dwarf)).toBe(dwarf);
    expect(isTranslated(dwarf)).toBe(false);
  });

  it("uses the built-in name and summary", async () => {
    await use("pt");
    const d = tx(dwarf);
    expect(d.name).toBe("Anão");
    expect(d.summary).toMatch(/^Um povo robusto/);
    expect(d.description).toBe(dwarf.description);
    expect(isTranslated(dwarf)).toBe(true);
    expect(isFullyTranslated(dwarf)).toBe(false);
    // The original is untouched: game logic keeps the pack's words.
    expect(dwarf.name).toBe("Dwarf");
  });

  it("applies a saved translation while it matches the pack text, and drops it when the pack changes", async () => {
    await use("pt");
    setContentTranslations([
      [
        dwarf.ref,
        { source: entryHash(dwarf), description: "Os anões nasceram da terra.", parts: { "Dwarven Toughness": { name: "Robustez Anã", description: "O seu máximo de pontos de vida aumenta 1." } } },
      ],
    ]);
    const d = tx(dwarf) as IndexedEntity<"species">;
    expect(d.description).toBe("Os anões nasceram da terra.");
    expect(d.traits[0].name).toBe("Robustez Anã");
    expect(txPart("Dwarven Toughness", "Your hit point maximum increases by 1.").name).toBe("Robustez Anã");
    expect(isFullyTranslated(dwarf)).toBe(true);

    const changed = { ...dwarf, description: "New text." } as IndexedEntity;
    expect(tx(changed).description).toBe("New text.");
  });
});

describe("assistant translation replies", () => {
  it("reads the JSON list even inside a code fence", () => {
    const reply = parseReply('```json\n[{"id":"a","name":"Anão","parts":[]}]\n```');
    expect(reply[0].name).toBe("Anão");
    expect(() => parseReply("Sorry, I can't.")).toThrow();
  });

  it("maps translated parts back to the original names", () => {
    const src = sourceOf(dwarf);
    const tr = toTranslation(src, { id: dwarf.ref, name: "Anão", description: "Texto.", parts: [{ name: "Robustez Anã", description: "Mais 1." }] });
    expect(tr.parts?.["Dwarven Toughness"]).toEqual({ name: "Robustez Anã", description: "Mais 1." });
    expect(tr.source).toBe(entryHash(dwarf));
    // The pack has no higher-level text, so none is kept even if the model invents some.
    expect(tr.higherLevel).toBeUndefined();
  });

  it("groups entries into batches", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ ...dwarf, ref: `p:${i}`, description: "x".repeat(1000) }) as IndexedEntity);
    const groups = batches(many);
    expect(groups.length).toBeGreaterThan(1);
    expect(groups.flat()).toHaveLength(30);
  });
});
