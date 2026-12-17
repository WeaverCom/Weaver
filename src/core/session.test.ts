import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { characterLocked, lockedSections, newCampaign } from "./campaign";
import { DEFAULT_GEN } from "./abilities";
import { levelUp, newCharacter, setAbilityGen, totalLevel, type Character } from "./character";
import { characterAtLevel, compareLevels } from "./compare";
import { featSlots } from "./feats";
import { clearTempHp, fullRecover, inspirationOnRest, longRest, regainWithSlot, resources, setTempHp, toggleSlot, useResource } from "./play";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { slotRegainTarget, turnOptions } from "./turn";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const make = (cls: string, level: number, patch: Partial<Character> = {}): Character => {
  let c = setAbilityGen(newCharacter("S"), { ...DEFAULT_GEN, method: "manual", base: { str: 10, dex: 14, con: 12, int: 10, wis: 12, cha: 16 } });
  for (let i = 0; i < level; i++) c = levelUp(c, `srd-5-2:${cls}`, reg);
  return { ...c, ...patch };
};

describe("Font of Inspiration", () => {
  it("reads the counter it refills from the text", () => {
    expect(slotRegainTarget("you can expend a spell slot (no action required) to regain one expended use of Bardic Inspiration.")).toBe("Bardic Inspiration");
  });
  it("is offered as its own option and spends a spell slot, not a Bardic Inspiration use", () => {
    let c = make("bard", 5);
    const font = turnOptions(c, reg).find((o) => o.name === "Font of Inspiration")!;
    expect(font.regain?.name).toBe("Bardic Inspiration");
    expect(font.resource).toBeUndefined();
    const id = resources(c, reg).find((r) => r.name === "Bardic Inspiration")!.id;
    c = useResource(c, id, 1, reg);
    const after = regainWithSlot(c, 1, id, reg);
    expect(resources(after, reg).find((r) => r.id === id)!.used).toBe(0);
    expect(after.play.slotsUsed[0]).toBe(1);
  });
});

describe("recovery", () => {
  it("removes temporary hit points", () => {
    expect(clearTempHp(setTempHp(make("bard", 1), 7)).play.hpTemp).toBe(0);
  });
  it("full recover refills slots, uses, conditions and exhaustion", () => {
    let c = make("bard", 5);
    c = toggleSlot(c, 1, true, reg);
    c = { ...c, play: { ...c.play, exhaustion: 3, conditions: ["x"], hpTemp: 4 } };
    const r = fullRecover(c, reg);
    expect(r.play).toMatchObject({ slotsUsed: [], exhaustion: 0, conditions: [], hpTemp: 0 });
  });
  it("Human Resourceful gives Heroic Inspiration on a long rest", () => {
    const human = make("fighter", 1, { speciesRef: "srd-5-2:human" });
    expect(inspirationOnRest(human, reg)).toBe(true);
    expect(longRest(human, reg).play.heroicInspiration).toBe(true);
    expect(longRest(make("fighter", 1), reg).play.heroicInspiration).toBe(false);
  });
});

describe("origin feat from species", () => {
  it("Human Versatile opens an origin feat slot", () => {
    const slots = featSlots(make("fighter", 1, { speciesRef: "srd-5-2:human" }), reg);
    expect(slots.some((s) => s.type === "origin")).toBe(true);
  });
});

describe("compare levels", () => {
  it("rebuilds an earlier level and lists what the later one adds", () => {
    const c = make("bard", 5);
    expect(totalLevel(characterAtLevel(c, 3, reg))).toBe(3);
    const cmp = compareLevels(c, 4, 5, reg);
    expect(cmp.rows.find((r) => r.label === "Proficiency bonus")).toMatchObject({ from: "+2", to: "+3", changed: true });
    expect(cmp.gained.map((g) => g.name)).toContain("Font of Inspiration");
  });
});

describe("GM lock", () => {
  it("is off by default", () => {
    const k = newCampaign("K", "5e-2024");
    expect(characterLocked(k)).toBe(false);
    expect(lockedSections(k, "a", 5, []).size).toBe(0);
    expect(characterLocked(undefined)).toBe(false);
  });
  it("keeps made decisions locked while a new choice is open", () => {
    const k = newCampaign("K", "5e-2024");
    const on = { ...k, rules: { ...k.rules, lockCharacters: true } };
    const all = lockedSections(on, "a", 5, []);
    expect([...all]).toContain("basics");
    expect(all.has("abilities")).toBe(true);
    // A new level asks for a feat and spells: only the feats step opens; species, abilities and the rest stay locked.
    const levelling = lockedSections(on, "a", 6, ["feats", "spells"]);
    expect(levelling.has("feats")).toBe(false);
    expect(levelling.has("basics")).toBe(true);
    expect(levelling.has("abilities")).toBe(true);
    // Nothing is locked before the first level.
    expect(lockedSections(on, "a", 0, []).size).toBe(0);
  });
});

describe("Bardic Inspiration die", () => {
  it("grows with level: d6, d8 at 5, d10 at 10, d12 at 15", () => {
    const die = (lvl: number) => resources(make("bard", lvl), reg).find((r) => r.name === "Bardic Inspiration")!.die;
    expect([die(4), die(5), die(10), die(15)]).toEqual([6, 8, 10, 12]);
  });
});

import { activeEffects } from "./active";
import { choiceKey, CUSTOM_PICK, equipmentSources, takeStartingEquipment } from "./equipment";
import { customItemStatus, declinedCustomItems } from "./mixing";

describe("what is active", () => {
  it("lists concentration, state, worn gear, bonuses and what's spent", () => {
    let c = make("fighter", 3);
    c = { ...c, play: { ...c.play, heroicInspiration: true, exhaustion: 2, concentration: "srd-5-2:bless" } };
    const ids = activeEffects(c, reg).map((g) => g.id);
    expect(ids).toEqual(expect.arrayContaining(["concentration", "state"]));
    const state = activeEffects(c, reg).find((g) => g.id === "state")!;
    expect(state.items.map((i) => i.name)).toEqual(expect.arrayContaining(["Heroic Inspiration", "Exhaustion"]));
    expect(activeEffects(make("fighter", 1), reg).find((g) => g.id === "spent")).toBeUndefined();
    const spent = activeEffects(useResource(make("fighter", 3), resources(make("fighter", 3), reg).find((r) => r.name === "Second Wind")!.id, 1, reg), reg).find((g) => g.id === "spent");
    expect(spent?.items[0].name).toBe("Second Wind");
  });
});

describe("own item in a starting-equipment choice", () => {
  it("is kept as a named item the GM approves", () => {
    const c = make("bard", 1);
    const source = equipmentSources(c, reg).find((s) => s.kind === "class")!;
    const gi = source.groups.findIndex((g) => g.options.some((o) => o.items.some((it) => it.choice)));
    expect(gi).toBeGreaterThanOrEqual(0);
    const opt = source.groups[gi].options.find((o) => o.items.some((it) => it.choice))!;
    const ii = opt.items.findIndex((it) => it.choice);
    const picks = source.groups.map((g, i) => (i === gi ? opt.label : g.options[0].label));
    const taken = takeStartingEquipment(c, source, picks, reg, { [choiceKey(gi, ii, 0)]: `${CUSTOM_PICK}Grandpa's Warhammer` });
    const own = taken.inventory.find((e) => e.homebrew);
    expect(own).toMatchObject({ name: "Grandpa's Warhammer", homebrew: true });
    expect(customItemStatus({}, taken.id, own!.id, true)).toBe("pending");
    expect(customItemStatus({}, taken.id, own!.id, false)).toBe("approved");
    expect(declinedCustomItems(taken, { [taken.id]: { [`item:${own!.id}`]: "declined" } })).toHaveLength(1);
    expect(declinedCustomItems(taken, {})).toHaveLength(0);
  });
});
