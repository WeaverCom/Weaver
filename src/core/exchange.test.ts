import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { levelUp, newCharacter, setAbilityGen } from "./character";
import { asCopy, exportCharacters, FILE_VERSION, ImportError, packsUsed, parseCharacterFile } from "./exchange";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";

const core = Pack.parse(srd);
const reg = ContentRegistry.from([core]);
const hero = () => {
  let c = setAbilityGen(newCharacter("Lyra"), { ...DEFAULT_GEN, method: "manual", base: { str: 8, dex: 14, con: 12, int: 10, wis: 10, cha: 16 } });
  c = levelUp(levelUp(c, "srd-5-2:bard", reg), "srd-5-2:bard", reg);
  return { ...c, speciesRef: "local-abc:tabaxi", custom: { ...c.custom, notes: "Owes the guild 50 gp." } };
};
const installed = [{ manifest: core.manifest }, { manifest: { ...core.manifest, id: "local-abc", name: "My import", version: "1.0.0" }, private: true }];

describe("export", () => {
  it("lists the packs a character uses, never their content", () => {
    const c = hero();
    expect([...packsUsed(c)].sort()).toEqual(["local-abc", "srd-5-2"]);
    const file = exportCharacters([c], installed);
    expect(file).toMatchObject({ format: "weaver.characters", version: FILE_VERSION });
    expect(file.packs).toEqual([
      { id: "srd-5-2", name: core.manifest.name, version: core.manifest.version, private: false },
      { id: "local-abc", name: "My import", version: "1.0.0", private: true },
    ]);
    expect(JSON.stringify(file)).not.toContain('"content"');
  });
});

describe("import", () => {
  it("round-trips a character exactly", () => {
    const c = hero();
    const text = JSON.stringify(exportCharacters([c], installed));
    const r = parseCharacterFile(
      text,
      installed.map((p) => p.manifest),
    );
    expect(r.characters[0]).toEqual(c);
    expect(r.missingPacks).toEqual([]);
  });
  it("reports missing packs, including private ones made elsewhere", () => {
    const text = JSON.stringify(exportCharacters([hero()], installed));
    const r = parseCharacterFile(text, [core.manifest]);
    expect(r.missingPacks).toEqual([{ id: "local-abc", name: "My import", version: "1.0.0", private: true }]);
  });
  it("migrates a bare (version 0) character and fills new fields from defaults", () => {
    const { feats: _f, spells: _s, custom: _c, sheet: _sh, ...old } = hero();
    void _f;
    void _s;
    void _c;
    void _sh;
    const r = parseCharacterFile(JSON.stringify(old), [core.manifest]);
    expect(r.characters[0]).toMatchObject({ name: "Lyra", feats: [], spells: [], sheet: { order: [], hidden: [] } });
  });
  it("rejects garbage, other files and newer versions with clear messages", () => {
    expect(() => parseCharacterFile("{nope", [])).toThrow(ImportError);
    expect(() => parseCharacterFile(JSON.stringify({ hello: 1 }), [])).toThrow(/isn't a Weaver character file/);
    expect(() => parseCharacterFile(JSON.stringify({ format: "weaver.characters", version: 99, characters: [] }), [])).toThrow(/newer version/);
  });
  it("skips unreadable characters but keeps the rest", () => {
    const file = exportCharacters([hero()], installed);
    const r = parseCharacterFile(JSON.stringify({ ...file, characters: [...file.characters, { name: "Broken", abilityScores: "x" }] }), [core.manifest]);
    expect(r.characters).toHaveLength(1);
    expect(r.skipped).toEqual(["Broken"]);
  });
  it("keep-both makes a copy with a new id", () => {
    const c = hero();
    const copy = asCopy(c);
    expect(copy.id).not.toBe(c.id);
    expect(copy.name).toBe("Lyra (imported)");
  });
});
