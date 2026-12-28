import { describe, expect, it } from "vitest";
import { etc, keygenAsync } from "@noble/ed25519";
import srd from "../../packs/srd-5-2/pack.json";
import srd2014 from "../../packs/srd-5-1/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { campaignFile, characterLocked, keepLocked, LOCKED_SECTIONS, lockViolations, mergeParty, newCampaign, parseCampaignFile, type Campaign } from "./campaign";
import { levelUp, newCharacter, setAbilityGen, type Character } from "./character";
import { addCompanion, hurtCompanion, removeCompanion } from "./companions";
import { acceptTransfer, makeTransfer, stepDown, trustedRulesSigner, verifyHandover } from "./handover";
import { addEffect, removeEffect, setToggle, toggleFeatures } from "./play";
import { levelForXp, levelKey, levelRequests, levelUpAllowed, readyToLevel, requestLevelUp, setStatus, xpToNext, isFrozen, addXp } from "./progress";
import { partyRecap } from "./recap";
import { ContentRegistry, nameFromRef } from "./registry";
import { Pack } from "./schema";
import { deriveSheet } from "./sheet";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const reg2014 = ContentRegistry.from([Pack.parse(srd2014)]);
const make = (cls: string, level: number): Character => {
  let c = setAbilityGen(newCharacter("Tess"), { ...DEFAULT_GEN, method: "manual", base: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 10 } });
  for (let i = 0; i < level; i++) c = levelUp(c, `srd-5-2:${cls}`, reg);
  return c;
};
const identity = async () => {
  const { secretKey, publicKey } = await keygenAsync();
  return { publicKey: etc.bytesToHex(publicKey), secretKey: etc.bytesToHex(secretKey) };
};

describe("changing GM", () => {
  it("hands the campaign over with a proof players can check, and a stranger can't fake one", async () => {
    const [oldDm, newDm, stranger] = [await identity(), await identity(), await identity()];
    let k: Campaign = newCampaign("K", "5e-2024");
    k = { ...k, link: { kind: "folder", name: "x", key: "k", dmKey: oldDm.publicKey, coDmKeys: [] } };
    const file = await makeTransfer(k, "handover", newDm.publicKey, oldDm);
    const { campaign: taken, mode } = acceptTransfer(file);
    expect(mode).toBe("handover");
    expect(taken.role).toBe("dm");
    expect(taken.link?.dmKey).toBe(newDm.publicKey);
    expect(await verifyHandover(taken.handover, taken.id)).toBe(true);
    // A player who pinned the old key accepts rules signed by the new one, with the proof.
    expect(await trustedRulesSigner(k.link, taken, newDm.publicKey)).toBe(true);
    expect(await trustedRulesSigner(k.link, taken, stranger.publicKey)).toBe(false);
    expect(await trustedRulesSigner(k.link, { ...taken, handover: undefined }, newDm.publicKey)).toBe(false);
    // The old device keeps only the rules, as a player.
    const old = stepDown(k);
    expect(old.role).toBe("player");
    expect(old.party).toEqual([]);
  });
  it("a co-GM is trusted next to the GM", async () => {
    const [dm, co] = [await identity(), await identity()];
    const k: Campaign = { ...newCampaign("K", "5e-2024"), link: { kind: "folder", name: "x", key: "k", dmKey: dm.publicKey, coDmKeys: [] } };
    const file = await makeTransfer(k, "co-dm", co.publicKey, dm);
    const { campaign } = acceptTransfer(file);
    expect(campaign.link?.dmKey).toBe(dm.publicKey);
    expect(campaign.link?.coDmKeys).toContain(co.publicKey);
    expect(await trustedRulesSigner(campaign.link, campaign, co.publicKey)).toBe(true);
  });
  it("refuses a bad key and a file that isn't a transfer", async () => {
    const dm = await identity();
    await expect(makeTransfer(newCampaign("K", "5e-2024"), "handover", "nope", dm)).rejects.toThrow();
    expect(() => acceptTransfer("{}")).toThrow();
    expect(() => parseCampaignFile(campaignFile(newCampaign("K", "5e-2024")))).not.toThrow();
  });
});

describe("advancement", () => {
  it("knows levels from XP and when a level is ready", () => {
    expect([levelForXp(0), levelForXp(300), levelForXp(899), levelForXp(355000)]).toEqual([1, 2, 2, 20]);
    const c = make("fighter", 1);
    expect(xpToNext(c)).toBe(300);
    expect(readyToLevel(addXp(c, 300))).toBe(true);
    expect(readyToLevel(addXp(c, 100))).toBe(false);
  });
  it("only lets a character level once the GM approved it, when the campaign asks", () => {
    const c = make("fighter", 2);
    const k = newCampaign("K", "5e-2024");
    expect(levelUpAllowed(k, c)).toBe(true);
    const strict = { ...k, rules: { ...k.rules, approveLevelUps: true } };
    expect(levelUpAllowed(strict, c)).toBe(false);
    const asked = requestLevelUp(c);
    expect(asked.levelRequest).toBe(3);
    expect(levelRequests({ ...strict, party: [asked] })).toHaveLength(1);
    const approved = { ...strict, mixes: { [c.id]: { [levelKey(3)]: "approved" as const } } };
    expect(levelUpAllowed(approved, c)).toBe(true);
    expect(levelRequests({ ...approved, party: [asked] })).toHaveLength(0);
  });
});

describe("status and locks", () => {
  it("retired and dead characters are frozen, and can come back", () => {
    const c = make("fighter", 1);
    expect(isFrozen(setStatus(c, "dead"))).toBe(true);
    expect(isFrozen(setStatus(setStatus(c, "retired"), "active"))).toBe(false);
  });
  it("a per-character override beats the campaign setting", () => {
    const k = newCampaign("K", "5e-2024");
    const on = { ...k, rules: { ...k.rules, lockCharacters: true }, lockOverrides: { a: "unlocked" as const } };
    expect(characterLocked(on, "a")).toBe(false);
    expect(characterLocked(on, "b")).toBe(true);
    expect(characterLocked({ ...k, lockOverrides: { a: "locked" as const } }, "a")).toBe(true);
  });
});

describe("companions", () => {
  it("tracks hit points within bounds", () => {
    let c = addCompanion(make("wizard", 1), { name: "Pip" }, reg);
    const id = c.companions[0].id;
    c = { ...c, companions: [{ ...c.companions[0], hpMax: 10, hpCurrent: 10 }] };
    expect(hurtCompanion(c, id, 4).companions[0].hpCurrent).toBe(6);
    expect(hurtCompanion(c, id, 99).companions[0].hpCurrent).toBe(0);
    expect(hurtCompanion(hurtCompanion(c, id, 4), id, -99).companions[0].hpCurrent).toBe(10);
    expect(removeCompanion(c, id).companions).toHaveLength(0);
  });
  it("takes hit points and AC from a stat block", () => {
    const def = reg.all("creature")[0];
    const c = addCompanion(make("wizard", 1), { name: "", creatureRef: def.ref }, reg);
    expect(c.companions[0]).toMatchObject({ creatureRef: def.ref, hpMax: def.hp.average, hpCurrent: def.hp.average });
  });
});

describe("switches and effects", () => {
  it("Rage adds melee damage only while it's on, growing with level", () => {
    let c = make("barbarian", 1);
    const [rage] = toggleFeatures(c, reg);
    expect(rage.name).toBe("Rage");
    const dmg = (x: Character) => deriveSheet(x, reg).attacks.find((a) => a.name === "Unarmed Strike")?.damage ?? "";
    const off = dmg(c);
    c = setToggle(c, rage.id, true);
    expect(dmg(c)).not.toBe(off);
    expect(dmg(setToggle(c, rage.id, false))).toBe(off);
  });
  it("a temporary effect's modifiers apply until it ends", () => {
    let c = make("fighter", 1);
    const base = deriveSheet(c, reg).combat.ac;
    c = addEffect(c, "Shield of Faith", [{ target: "ac", value: 2 }]);
    expect(deriveSheet(c, reg).combat.ac).toBe(base + 2);
    expect(deriveSheet(removeEffect(c, c.play.effects[0].id), reg).combat.ac).toBe(base);
  });
});

describe("session recap", () => {
  it("lists each character with hit points and what's spent", () => {
    const text = partyRecap([make("fighter", 2)], reg, () => "");
    expect(text).toContain("Tess");
    expect(text).toMatch(/Hit points: \d+\/\d+/);
  });
});

import { concentrationDc, currentHp, damage, heal, resolveConcentration, rollDeathSave, setDeathSave } from "./play";

describe("dropping to 0 and dying", () => {
  const down = (c: Character) => damage(c, 999, reg);
  it("falls unconscious at 0, and ends concentration", () => {
    let c = make("fighter", 3);
    const max = currentHp(c, reg).max;
    c = { ...c, play: { ...c.play, concentration: "srd-5-2:bless" } };
    c = damage(c, max, reg);
    expect(currentHp(c, reg).current).toBe(0);
    expect(c.status).toBe("active");
    expect(c.play.concentration).toBeUndefined();
  });
  it("kills outright when the damage left over equals the maximum", () => {
    const c = make("fighter", 3);
    const max = currentHp(c, reg).max;
    expect(damage(c, max * 2, reg).status).toBe("dead");
    expect(damage(c, max * 2 - 1, reg).status).toBe("active");
  });
  it("a hit while down is a failed save, two on a critical hit, and the third failure is death", () => {
    let c = damage(make("fighter", 3), 20, reg);
    c = damage(make("fighter", 3), currentHp(make("fighter", 3), reg).max, reg);
    c = damage(c, 1, reg);
    expect(c.play.deathSaves.fail).toBe(1);
    c = damage(c, 1, reg, { crit: true });
    expect(c.play.deathSaves.fail).toBe(3);
    expect(c.status).toBe("dead");
  });
  it("damage at least the maximum kills someone who is down", () => {
    const d = down(make("fighter", 1));
    const dead = damage({ ...d, status: "active" }, currentHp(d, reg).max, reg);
    expect(dead.status).toBe("dead");
  });
  it("three successes make them stable, three failures kill them, natural 20 gets them up, natural 1 is two failures", () => {
    const start = damage(make("fighter", 3), currentHp(make("fighter", 3), reg).max, reg);
    let c = start;
    for (const roll of [10, 15, 12]) c = rollDeathSave(c, roll, reg);
    expect(c.play.stable).toBe(true);
    expect(c.status).toBe("active");
    expect(heal(c, 3, reg).play.stable).toBe(false);
    let f = start;
    for (const roll of [3, 9, 5]) f = rollDeathSave(f, roll, reg);
    expect(f.status).toBe("dead");
    expect(currentHp(rollDeathSave(start, 20, reg), reg).current).toBe(1);
    expect(rollDeathSave(start, 1, reg).play.deathSaves.fail).toBe(2);
    expect(setDeathSave(setDeathSave(setDeathSave(start, "fail", 1), "fail", 2), "fail", 3).status).toBe("dead");
  });
  it("damage while concentrating asks for a save, DC 10 or half the damage", () => {
    expect(concentrationDc(8)).toBe(10);
    expect(concentrationDc(30)).toBe(15);
    let c = { ...make("wizard", 5) };
    c = { ...c, play: { ...c.play, concentration: "srd-5-2:bless" } };
    const hit = damage(c, 6, reg);
    expect(hit.play.concentrationCheck).toBe(10);
    expect(resolveConcentration(hit, false).play.concentration).toBeUndefined();
    expect(resolveConcentration(hit, true).play.concentration).toBe("srd-5-2:bless");
    expect(resolveConcentration(hit, true).play.concentrationCheck).toBeUndefined();
  });
});

import { durationRounds, nextRound, trackSpell } from "./durations";
import { endConcentration } from "./play";

describe("durations", () => {
  it("reads spell durations in rounds", () => {
    expect(durationRounds("Concentration, up to 1 minute")).toBe(10);
    expect(durationRounds("10 minutes")).toBe(100);
    expect(durationRounds("Up to 1 hour")).toBe(600);
    expect(durationRounds("8 hours")).toBe(4800);
    expect(durationRounds("Instantaneous")).toBeUndefined();
    expect(durationRounds("Until dispelled")).toBeUndefined();
  });
  it("times a cast spell, counts down, and ends it with its concentration", () => {
    const bless = reg.all("spell").find((s) => s.name === "Bless")!;
    let c = make("wizard", 3);
    expect(trackSpell(c, bless).play.effects).toHaveLength(0);
    c = { ...c, play: { ...c.play, trackDurations: true, concentration: bless.ref } };
    c = trackSpell(c, bless);
    expect(c.play.effects[0]).toMatchObject({ name: "Bless", rounds: 10, spell: bless.ref });
    const r = nextRound(c);
    expect(r.character.play.round).toBe(1);
    expect(r.character.play.effects[0].rounds).toBe(9);
    expect(endConcentration(c).play.effects).toHaveLength(0);
    let x: Character = { ...c, play: { ...c.play, effects: [{ ...c.play.effects[0], rounds: 1 }] } };
    const last = nextRound(x);
    expect(last.ended).toEqual(["Bless"]);
    expect(last.character.play.concentration).toBeUndefined();
    x = last.character;
    expect(x.play.effects).toHaveLength(0);
  });
});

import { carryReport } from "./encumbrance";

describe("carrying weight", () => {
  const entry = (name: string, extra: object = {}) => ({
    id: crypto.randomUUID(),
    ref: reg.all("item").find((i) => i.name === name)!.ref,
    name: "",
    quantity: 1,
    equipped: false,
    attuned: false,
    notes: "",
    modifiers: [],
    ...extra,
  });
  it("is off by default, and variant mode slows a heavy load", () => {
    let c = make("fighter", 1);
    expect(carryReport(c, reg).level).toBe("light");
    c = { ...c, inventory: [entry("Chain Mail", { quantity: 3 }), entry("Backpack")] }; // 165 + 5 lb, STR 16: 5xSTR = 80, 10xSTR = 160
    const speed = (x: Character) => deriveSheet(x, reg).combat.speed;
    const base = speed(c);
    expect(carryReport({ ...c, encumbrance: "off" }, reg).speedPenalty).toBe(0);
    expect(speed({ ...c, encumbrance: "standard" })).toBe(base);
    const v = { ...c, encumbrance: "variant" as const };
    expect(carryReport(v, reg)).toMatchObject({ level: "heavy", speedPenalty: 20, disadvantage: true });
    expect(speed(v)).toBe(base - 20);
  });
  it("items in a Bag of Holding or on a companion weigh nothing on you", () => {
    let c: Character = { ...make("fighter", 1), encumbrance: "standard" };
    c = addCompanion(c, { name: "Mule" }, reg);
    const bag = entry("Bag of Holding");
    const heavy = entry("Chain Mail", { quantity: 20, inside: bag.id });
    const onMule = entry("Chain Mail", { quantity: 20, inside: c.companions[0].id });
    c = { ...c, inventory: [bag, heavy, onMule] };
    expect(carryReport(c, reg).carried).toBe(5);
    expect(carryReport({ ...c, inventory: [entry("Chain Mail", { quantity: 20 })] }, reg).level).toBe("over");
  });
});

import { skillProblems } from "./skills";
import { arrayFor, openChoices, quickStart, randomName } from "./quickstart";

describe("quick start", () => {
  it("sends the best scores to the class's main abilities", () => {
    expect(arrayFor(["str", "con"])).toMatchObject({ str: 15, con: 14 });
    expect(arrayFor(["cha"]).cha).toBe(15);
  });
  it("builds a character with nothing important left to choose", () => {
    for (const cls of ["fighter", "bard", "wizard", "cleric", "rogue"]) {
      const c = quickStart(newCharacter("Q"), `srd-5-2:${cls}`, reg, () => 0.3);
      expect(c.classes[0].classRef).toBe(`srd-5-2:${cls}`);
      expect(c.speciesRef).toBeTruthy();
      expect(c.backgroundRef).toBeTruthy();
      expect(openChoices(c, reg), `${cls}: ${JSON.stringify(allPending(c))}`).toBe(0);
    }
  });
  it("does so in both editions, for every class, whatever species and background come up", () => {
    for (const [edition, ruleset, r] of [
      ["srd-5-2", "5e-2024", reg],
      ["srd-5-1", "5e-2014", reg2014],
    ] as const)
      for (const cls of r.all("class"))
        for (let i = 0; i < 9; i++) {
          const c = quickStart({ ...newCharacter("Q"), ruleset }, `${edition}:${cls.id}`, r, () => i / 9);
          const open = allPendingChoices(c, r).map((p) => p.label);
          expect(open, `${edition} ${cls.id}, ${c.speciesRef} ${c.speciesVariantId ?? ""}`).toEqual([]);
          expect(skillProblems(c, r), `${edition} ${cls.id}, ${c.backgroundRef}`).toEqual([]);
        }
  });
  it("makes up names", () => {
    expect(randomName(() => 0.5).length).toBeGreaterThan(3);
  });
});

import { allPendingChoices } from "./choices";
const allPending = (c: Character) => allPendingChoices(c, reg).map((p) => p.label);

import { handoutsFor, sharedCampaign } from "./campaign";
import {
  addCombatant,
  addStashItem,
  characterIssues,
  claimGift,
  currentCombatant,
  giveGold,
  giveItem,
  hurtCombatant,
  nextTurn,
  removeCombatant,
  startCombat,
  turnOrder,
  unclaimedGifts,
  setStashGold,
} from "./campaignTools";

describe("loot and gifts", () => {
  it("hands an item to a character, who takes it into the inventory", () => {
    const ch = make("fighter", 1);
    let k = addStashItem(newCampaign("K", "5e-2024"), { name: "Rope", quantity: 2, notes: "" });
    k = { ...k, party: [ch] };
    k = giveItem(k, k.stash.items[0].id, ch.id, 1);
    expect(k.stash.items[0].quantity).toBe(1);
    const [gift] = unclaimedGifts(k, ch);
    expect(gift.name).toBe("Rope");
    const taken = claimGift(ch, gift, reg);
    expect(taken.inventory.at(-1)).toMatchObject({ quantity: 1 });
    expect(unclaimedGifts(k, taken)).toHaveLength(0);
    expect(claimGift(taken, gift, reg).inventory).toHaveLength(taken.inventory.length);
  });
  it("gold leaves the stash and arrives in the purse", () => {
    const ch = make("fighter", 1);
    let k = setStashGold({ ...newCampaign("K", "5e-2024"), party: [ch] }, 50);
    k = giveGold(k, ch.id, 80);
    expect(k.stash.gp).toBe(0);
    expect(claimGift(ch, k.gifts[0], reg).coins.gp).toBe(ch.coins.gp + 50);
  });
  it("the shared campaign never carries the stash", () => {
    const k = addStashItem(newCampaign("K", "5e-2024"), { name: "Crown", quantity: 1, notes: "" });
    expect(sharedCampaign(k).stash.items).toEqual([]);
  });
});

describe("initiative", () => {
  it("orders by initiative, passes turns, advances rounds", () => {
    let k = newCampaign("K", "5e-2024");
    k = addCombatant(k, { name: "Goblin", initiative: 12, hp: 7, hpMax: 7, ac: 15 });
    k = addCombatant(k, { name: "Tess", initiative: 18, characterId: "t" });
    k = addCombatant(k, { name: "Orc", initiative: 12 });
    k = startCombat(k);
    expect(turnOrder(k.combat!).map((x) => x.name)).toEqual(["Tess", "Goblin", "Orc"]);
    expect(currentCombatant(k.combat)?.name).toBe("Tess");
    k = nextTurn(nextTurn(nextTurn(k)));
    expect(k.combat).toMatchObject({ round: 2, turn: 0 });
    const goblin = k.combat!.combatants.find((x) => x.name === "Goblin")!;
    expect(hurtCombatant(k, goblin.id, 5).combat!.combatants.find((x) => x.id === goblin.id)!.hp).toBe(2);
    expect(hurtCombatant(k, goblin.id, 50).combat!.combatants.find((x) => x.id === goblin.id)!.hp).toBe(0);
    expect(removeCombatant(k, goblin.id).combat!.combatants).toHaveLength(2);
  });
  it("nobody gets an initiative until it's rolled or typed, and they go last meanwhile", () => {
    let k = addCombatant(newCampaign("K", "5e-2024"), { name: "Goblin" });
    expect(k.combat!.combatants[0].initiative).toBeUndefined();
    k = addCombatant(k, { name: "Tess", initiative: 3 });
    expect(turnOrder(k.combat!).map((x) => x.name)).toEqual(["Tess", "Goblin"]);
  });
  it("players don't see monsters' hit points or AC", () => {
    let k = addCombatant(newCampaign("K", "5e-2024"), { name: "Goblin", initiative: 5, hp: 7, hpMax: 7, ac: 15 });
    k = addCombatant(k, { name: "Tess", initiative: 9, characterId: "t", hp: 20, hpMax: 20, ac: 16 });
    const shown = sharedCampaign(startCombat(k)).combat!.combatants;
    expect(shown.find((x) => x.name === "Goblin")).toMatchObject({ hp: undefined, ac: undefined });
    expect(shown.find((x) => x.name === "Tess")).toMatchObject({ hp: 20, ac: 16 });
  });
});

describe("handouts and the character check", () => {
  it("handouts go to everyone or to chosen characters", () => {
    const k = {
      ...newCampaign("K", "5e-2024"),
      handouts: [
        { id: "1", kind: "quest" as const, title: "All", body: "", to: [], status: "open" as const, hidden: false, updatedAt: "" },
        { id: "2", kind: "npc" as const, title: "Only Tess", body: "", to: ["t"], status: "open" as const, hidden: false, updatedAt: "" },
        { id: "3", kind: "handout" as const, title: "Draft", body: "", to: [], status: "open" as const, hidden: true, updatedAt: "" },
      ],
    };
    expect(handoutsFor(k, ["t"]).map((h) => h.title)).toEqual(["All", "Only Tess"]);
    expect(handoutsFor(k, ["x"]).map((h) => h.title)).toEqual(["All"]);
    expect(sharedCampaign(k).handouts.map((h) => h.title)).toEqual(["All", "Only Tess"]);
    expect(sharedCampaign({ ...k, veiled: true }).handouts).toEqual([]);
  });
  it("flags unfinished characters and own items waiting for the GM", () => {
    const k = newCampaign("K", "5e-2024");
    expect(characterIssues(newCharacter("New"), reg, k)[0].text).toMatch(/Not started/);
    const done = quickStart(newCharacter("Q"), "srd-5-2:fighter", reg, () => 0.2);
    expect(characterIssues(done, reg, k)).toEqual([]);
    const own = { ...done, inventory: [...done.inventory, { id: "x", name: "Moon Blade", quantity: 1, equipped: false, attuned: false, homebrew: true, notes: "", modifiers: [] }] };
    expect(characterIssues(own, reg, k).some((i) => i.text.includes("Moon Blade"))).toBe(true);
  });
});

import {
  addToPack,
  creatureStatText,
  creatureToCombatant,
  creatureToNpc,
  entityToHandout,
  handoutToLoreEntry,
  itemToStash,
  loreEntryToHandout,
  npcStats,
  npcToCombatant,
  npcToCreature,
  stashItemToItem,
} from "./bridge";
import { newManifest } from "./authoring";

describe("compendium and campaign, both ways", () => {
  const goblin = reg.all("creature").find((c) => c.name === "Goblin Warrior") ?? reg.all("creature")[0];
  it("a stat block becomes a hidden NPC with its numbers, and remembers where it came from", () => {
    const { campaign, entryId } = creatureToNpc(newCampaign("K", "5e-2024"), goblin);
    const entry = campaign.lore.entries.find((e) => e.id === entryId)!;
    expect(entry).toMatchObject({ name: goblin.name, ref: goblin.ref });
    expect(entry.reveal).toEqual({ mode: "hidden" });
    expect(entry.fields.find((f) => /Stat block/.test(f.label))!.value).toContain(`AC ${goblin.ac}`);
    expect(creatureStatText(goblin)).toContain(`HP ${goblin.hp.average}`);
  });
  it("an NPC goes into the fight with the stat block's numbers, or the ones typed in its text", () => {
    const { campaign, entryId } = creatureToNpc(newCampaign("K", "5e-2024"), goblin);
    const entry = campaign.lore.entries.find((e) => e.id === entryId)!;
    expect(npcToCombatant(entry, reg)).toMatchObject({ hp: goblin.hp.average, ac: goblin.ac, creatureRef: goblin.ref });
    const typed = { ...entry, ref: undefined, fields: [{ id: "a", label: "Notes", value: "A guard. AC 16, HP 27, speed 30", reveal: { mode: "inherit" as const } }] };
    expect(npcStats(typed, reg)).toMatchObject({ ac: 16, hp: 27 });
    expect(creatureToCombatant(goblin)).toMatchObject({ creatureRef: goblin.ref });
  });
  it("an NPC saved to a pack becomes a valid creature, from its stat block or from its text", () => {
    const { campaign, entryId } = creatureToNpc(newCampaign("K", "5e-2024"), goblin);
    const entry = campaign.lore.entries.find((e) => e.id === entryId)!;
    const pack = { manifest: newManifest("mine", "Mine", "5e-2024"), content: [] };
    const a = addToPack(pack, npcToCreature(entry, reg));
    expect(a.pack.content[0]).toMatchObject({ kind: "creature", ac: goblin.ac });
    const b = addToPack(
      a.pack,
      npcToCreature({ ...entry, ref: undefined, name: "Captain Mara", fields: [{ id: "x", label: "Notes", value: "AC 17, HP 40, CR 3", reveal: { mode: "inherit" } }] }, reg),
    );
    expect(b.pack.content[1]).toMatchObject({ name: "Captain Mara", ac: 17, cr: "3" });
    expect(Pack.safeParse(b.pack).success).toBe(true);
    expect(addToPack(b.pack, npcToCreature(entry, reg)).id).toBe(`${a.id}-2`);
  });
  it("items and handouts move too", () => {
    const sword = reg.all("item").find((i) => i.name === "Dagger")!;
    let k = itemToStash(itemToStash(newCampaign("K", "5e-2024"), sword), sword);
    expect(k.stash.items).toEqual([expect.objectContaining({ name: "Dagger", quantity: 2, ref: sword.ref })]);
    expect(stashItemToItem(k.stash.items[0], reg)).toMatchObject({ kind: "item", name: "Dagger" });
    k = entityToHandout(k, { name: "Fireball", description: "Boom.", kind: "spell" });
    expect(k.handouts[0]).toMatchObject({ title: "Fireball", kind: "handout" });
    const made = handoutToLoreEntry(k, k.handouts[0]);
    expect(made.campaign.lore.entries.at(-1)).toMatchObject({ name: "Fireball" });
    const shared = loreEntryToHandout(made.campaign, made.campaign.lore.entries.at(-1)!);
    expect(shared.handouts.at(-1)!.body).toContain("Boom.");
  });
});

import { accentProps, arranged, isArranged, movePart, readable, renamePart, resetScreen, toggleCompact, toggleHidden, visibleParts } from "./layout";

describe("arranging screens", () => {
  const parts = [
    { id: "a", label: "A" },
    { id: "b", label: "B" },
    { id: "c", label: "C" },
  ];
  it("reorders, hides and compacts per screen, and a new part lands last", () => {
    let c = make("fighter", 1);
    expect(arranged(parts, { order: [], hidden: [], compact: [], labels: {} }).map((p) => p.id)).toEqual(["a", "b", "c"]);
    c = movePart(c, "s", parts, "c", -1);
    c = toggleHidden(c, "s", "a");
    c = toggleCompact(c, "s", "b");
    const shown = visibleParts([...parts, { id: "d", label: "D" }], c.layout.s);
    expect(shown.map((p) => p.id)).toEqual(["b", "c", "d"].sort((x, y) => ["a", "c", "b", "d"].indexOf(x) - ["a", "c", "b", "d"].indexOf(y)));
    expect(arranged(parts, c.layout.s).find((p) => p.id === "b")!.compact).toBe(true);
    expect(isArranged(c, "s")).toBe(true);
    expect(isArranged(c, "other")).toBe(false);
    expect(isArranged(resetScreen(c, "s"), "s")).toBe(false);
  });
  it("moving past the ends does nothing, and unknown saved ids are ignored", () => {
    let c = make("fighter", 1);
    expect(movePart(c, "s", parts, "a", -1)).toBe(c);
    c = { ...c, layout: { s: { order: ["zzz", "c"], hidden: ["gone"], compact: [], labels: {} } } };
    expect(arranged(parts, c.layout.s).map((p) => p.id)).toEqual(["c", "a", "b"]);
  });
  it("renames a part, keeps the original, and an empty name goes back to it", () => {
    let c = make("fighter", 1);
    c = renamePart(c, "s", "b", "  Loot  ");
    const b = arranged(parts, c.layout.s).find((p) => p.id === "b")!;
    expect([b.label, b.defaultLabel]).toEqual(["Loot", "B"]);
    expect(isArranged(c, "s")).toBe(true);
    c = renamePart(c, "s", "b", "");
    expect(arranged(parts, c.layout.s).find((p) => p.id === "b")!.label).toBe("B");
    expect(isArranged(c, "s")).toBe(false);
  });
  it("takes a named or custom accent, and ignores anything else", () => {
    const c = make("fighter", 1);
    expect(setAccent(c, "sea").accent).toBe("sea");
    expect(setAccent(c, "#AABBCC").accent).toBe("#aabbcc");
    expect(setAccent(c, "red; background:url(x)").accent).toBe("");
    expect(accentProps("")).toEqual({});
    expect(accentProps("moss")).toEqual({ "data-accent": "moss" });
    expect(accentProps("#ffff00").style).toMatchObject({ "--picked": "#ffff00", "--on-picked": "#000000", "--picked-dark": "#ffff00" });
    // A yellow is marked, so what is yellow on every screen can change colour on it.
    for (const yellow of ["#ffff00", "#ffd034", "#e2b85c", "#ffc000"]) expect(accentProps(yellow)).toHaveProperty("data-yellow");
    for (const other of ["#1e2246", "#ff7a00", "#835700", "#ffffff", "#808080", "#7ac943", "#c8280a"]) expect(accentProps(other)).not.toHaveProperty("data-yellow");
    expect(accentProps("#1e2246").style).toMatchObject({ "--on-picked": "#ffffff", "--picked-light": "#1e2246" });
    // Words in yellow don't read on a white page, nor in dark blue at night.
    expect(accentProps("#ffff00").style?.["--picked-light"]).not.toBe("#ffff00");
    expect(accentProps("#1e2246").style?.["--picked-dark"]).not.toBe("#1e2246");
    expect(readable("#808080", "light")).toMatch(/^#[0-9a-f]{6}$/);
  });
});

import { ACCENTS, setAccent, setAllCompact, togglePin } from "./layout";

describe("quiet customization: pins, accent, compact everything", () => {
  it("pins and unpins, and keeps the newest 40", () => {
    let c = make("fighter", 1);
    c = togglePin(c, "spell:a");
    expect(c.pins).toEqual(["spell:a"]);
    expect(togglePin(c, "spell:a").pins).toEqual([]);
    for (let i = 0; i < 50; i++) c = togglePin(c, `k${i}`);
    expect(c.pins).toHaveLength(40);
    expect(c.pins.at(-1)).toBe("k49");
  });
  it("only known accent colours are kept", () => {
    const c = make("fighter", 1);
    expect(setAccent(c, "moss").accent).toBe("moss");
    expect(setAccent(c, "neon").accent).toBe("");
    expect(ACCENTS.map(([id]) => id)).toContain("");
  });
  it("compact everything works across screens and can be undone", () => {
    const screens = [
      {
        screen: "a",
        parts: [
          { id: "x", label: "X" },
          { id: "y", label: "Y" },
        ],
      },
      { screen: "b", parts: [{ id: "z", label: "Z" }] },
    ];
    let c = setAllCompact(make("fighter", 1), screens, true);
    expect(c.layout.a.compact).toEqual(["x", "y"]);
    expect(c.layout.b.compact).toEqual(["z"]);
    c = setAllCompact(c, screens, false);
    expect(c.layout.a.compact).toEqual([]);
  });
});

import { givenSpells, redundantSpells, spellOptions, castingSources, addSpell, effectiveSpells } from "./spellcasting";
import { packRole, describeRole } from "./packRole";

describe("no repeats: what the character already has isn't offered again", () => {
  const druid = () => make("druid", 3);
  const src = (c: Character) => castingSources(c, reg)[0];
  it("a granted spell is not offered as a pick, and can't be added", () => {
    // Make a spell always prepared by the class by granting it on the class for this test.
    const speak = reg.all("spell").find((s) => s.name === "Speak with Animals")!;
    const granted = ContentRegistry.from([
      Pack.parse({ ...srd, content: srd.content.map((e: any) => (e.kind === "class" && e.name === "Druid" ? { ...e, grantedSpells: [{ level: 1, spells: [speak.ref], kind: "prepared" }] } : e)) }),
    ]);
    const c = make("druid", 3);
    const s = castingSources(c, granted)[0];
    expect(givenSpells(c, granted).has(speak.ref)).toBe(true);
    expect(spellOptions(c, s, "prepared", granted).some((o) => o.ref === speak.ref)).toBe(false);
    expect(() => addSpell(c, s, "prepared", speak.ref, granted)).toThrow(/isn't available/);
    // A different spell is fine.
    const other = spellOptions(c, s, "prepared", granted)[0];
    expect(addSpell(c, s, "prepared", other.ref, granted).spells).toHaveLength(1);
  });
  it("the 2024 Druid already gets Speak with Animals, so it isn't offered as a level 1 pick", () => {
    const c = druid();
    const speak = reg.all("spell").find((s) => s.name === "Speak with Animals")!;
    expect(givenSpells(c, reg).get(speak.ref)).toBe("Druid");
    expect(spellOptions(c, src(c), "prepared", reg).some((o) => o.ref === speak.ref)).toBe(false);
  });
  it("a pick that something else gives later is flagged, and no longer fills a slot", () => {
    const plain = druid();
    const s = src(plain);
    const speak = spellOptions(plain, s, "prepared", reg).find((o) => o.level === 1)!;
    const picked = addSpell(plain, s, "prepared", speak.ref, reg);
    expect(effectiveSpells(picked, s, "prepared", reg)).toHaveLength(1);
    const granted = ContentRegistry.from([
      Pack.parse({ ...srd, content: srd.content.map((e: any) => (e.kind === "class" && e.name === "Druid" ? { ...e, grantedSpells: [{ level: 1, spells: [speak.ref], kind: "prepared" }] } : e)) }),
    ]);
    const dupes = redundantSpells(picked, granted);
    expect(dupes).toHaveLength(1);
    expect(dupes[0].ref).toBe(speak.ref);
    expect(effectiveSpells(picked, castingSources(picked, granted)[0], "prepared", granted)).toHaveLength(0);
  });
  it("two lists can't both hold the same spell", () => {
    const c = druid();
    const s = src(c);
    const first = spellOptions(c, s, "prepared", reg)[0];
    const withIt = addSpell(c, s, "prepared", first.ref, reg);
    expect(spellOptions(withIt, s, "prepared", reg).some((o) => o.ref === first.ref)).toBe(false);
  });
});

describe("rulesets and expansions", () => {
  it("the core and any game system are rulesets; a pack that builds on one is an expansion", () => {
    expect(packRole(Pack.parse(srd))).toBe("ruleset");
    const exp = Pack.parse({ manifest: { ...srd.manifest, id: "extras", name: "Extras", dependencies: { "srd-5-2": "1.0.0" } }, content: [] });
    expect(packRole(exp)).toBe("expansion");
    expect(describeRole(exp).summary).toMatch(/expansion/i);
    const sysPack = Pack.parse({ manifest: { ...srd.manifest, id: "my-game", name: "My Game", ruleset: "my-game", dependencies: {} }, content: [{ kind: "system", id: "my-game", name: "My Game" }] });
    expect(packRole(sysPack)).toBe("ruleset");
    expect(describeRole(sysPack).summary).toMatch(/game system/);
  });
});

import { addEncounterMember, encounterFromCombat, loadEncounter, newEncounter } from "./campaignTools";
import { sharedCombat } from "./campaign";
describe("prepared fights", () => {
  it("are kept by the GM, load into the tracker without rolling, and join a fight in progress", () => {
    const made = newEncounter(newCampaign("K", "5e-2024"), "Goblin ambush");
    let c = addEncounterMember(made.campaign, made.id, { name: "Goblin", creatureRef: "srd:goblin", hpMax: 7, ac: 15, count: 2 });
    c = addEncounterMember(c, made.id, { name: "Goblin", creatureRef: "srd:goblin", hpMax: 7, ac: 15 });
    c = addEncounterMember(c, made.id, { name: "Boss" });
    expect(c.encounters[0].members.map((m) => [m.name, m.count])).toEqual([
      ["Goblin", 3],
      ["Boss", 1],
    ]);
    expect(sharedCampaign(c).encounters).toEqual([]);
    expect(campaignFile(c)).not.toContain("Goblin ambush");

    const loaded = loadEncounter(c, made.id, [{ name: "Tess", characterId: "t" }]);
    expect(loaded.combat?.active).toBe(false);
    expect(loaded.combat?.combatants.map((x) => x.name)).toEqual(["Tess", "Goblin 1", "Goblin 2", "Goblin 3", "Boss"]);
    expect(loaded.combat?.combatants.every((x) => x.initiative === undefined)).toBe(true);
    expect(loaded.combat?.combatants[1]).toMatchObject({ hp: 7, hpMax: 7, ac: 15, creatureRef: "srd:goblin" });
    // Not started yet: players see nobody.
    expect(sharedCombat(loaded.combat!).combatants).toEqual([]);

    const fighting = { ...loaded, combat: { ...loaded.combat!, active: true, round: 1 } };
    const more = loadEncounter(fighting, made.id, []);
    expect(more.combat?.combatants).toHaveLength(9);
    expect(sharedCombat(more.combat!).combatants).toHaveLength(9);

    const back = encounterFromCombat(loaded, "Again");
    expect(back.campaign.encounters[1].members.map((m) => [m.name, m.count])).toEqual([
      ["Goblin", 3],
      ["Boss", 1],
    ]);
  });
});

describe("fighters from the world", () => {
  it("remember their entry for the GM, never for players", () => {
    const made = newEncounter(newCampaign("K", "5e-2024"), "Ambush");
    let c = addEncounterMember(made.campaign, made.id, { name: "Baron", entryId: "baron" });
    c = loadEncounter(c, made.id, []);
    expect(c.combat?.combatants[0].entryId).toBe("baron");
    expect(sharedCombat({ ...c.combat!, active: true }).combatants[0].entryId).toBeUndefined();
  });
});

describe("the GM's lock against changed files and undo", () => {
  const all = new Set<string>(LOCKED_SECTIONS);
  it("lets a locked character level up and add the new level's choices", () => {
    const before = make("fighter", 3);
    const after = levelUp(before, "srd-5-2:fighter", reg);
    expect(lockViolations(before, after, all)).toEqual([]);
  });
  it("catches changed decisions and puts only those back", () => {
    const base = make("fighter", 3);
    const before = { ...base, speciesRef: "srd-5-2:elf", backgroundRef: "srd-5-2:soldier", skills: { picks: [{ skill: "athletics", source: "class" }], expertise: [] } };
    const after = { ...before, name: "Renamed", speciesRef: "srd-5-2:dwarf", skills: { picks: [], expertise: [] }, hp: { ...before.hp, method: "max" as const } };
    expect(lockViolations(before, after, all)).toEqual(["basics", "skills", "hp"]);
    expect(lockViolations(before, after, new Set(["background"]))).toEqual([]);
    const fixed = keepLocked(before, after, lockViolations(before, after, all));
    expect(fixed.speciesRef).toBe("srd-5-2:elf");
    expect(fixed.hp.method).toBe(before.hp.method);
    expect(fixed.name).toBe("Renamed");
  });
  it("the GM's party keeps locked decisions from a player's newer file", () => {
    const k = { ...newCampaign("K", "5e-2024"), rules: { ...newCampaign("K", "5e-2024").rules, lockCharacters: true } };
    const mine = { ...make("fighter", 3), speciesRef: "srd-5-2:elf", updatedAt: "2026-01-01T00:00:00.000Z" };
    const withParty = mergeParty(k, [mine]).campaign;
    const cheat = { ...mine, speciesRef: "srd-5-2:dwarf", coins: { ...mine.coins, gp: 50 }, updatedAt: "2026-02-01T00:00:00.000Z" };
    const r = mergeParty(withParty, [cheat]);
    expect(r.kept.map((x) => x.sections)).toEqual([["basics"]]);
    expect(r.campaign.party[0].speciesRef).toBe("srd-5-2:elf");
    expect(r.campaign.party[0].coins.gp).toBe(50);
    // A step with a choice still open may change.
    expect(mergeParty(withParty, [cheat], () => ["basics"]).kept).toEqual([]);
  });
});

import { claimGifts } from "./campaignTools";
import { consumeItem, itemSource, longRest, resources, useResource } from "./play";

describe("gifts arrive by themselves", () => {
  it("everything waiting lands in the inventory at once, and only once", () => {
    const ch = make("fighter", 1);
    let k = addStashItem(newCampaign("K", "5e-2024"), { name: "Rope", quantity: 2, notes: "" });
    k = setStashGold({ ...k, party: [ch] }, 10);
    k = giveGold(giveItem(k, k.stash.items[0].id, ch.id, 2), ch.id, 10);
    const r = claimGifts(k, ch, reg);
    expect(r.gifts).toHaveLength(2);
    expect(r.itemIds).toHaveLength(1);
    expect(r.character.coins.gp).toBe(ch.coins.gp + 10);
    expect(claimGifts(k, r.character, reg).gifts).toHaveLength(0);
  });
});

describe("items with uses", () => {
  it("counts an item's charges, spends them and brings them back on a long rest", () => {
    const ch = make("wizard", 1);
    const wand = { id: "w", name: "Old wand", quantity: 1, equipped: false, attuned: false, notes: "", modifiers: [], charges: 3 };
    let c: typeof ch = { ...ch, inventory: [...ch.inventory, wand] };
    const r = resources(c, reg).find((x) => x.id.startsWith(`${itemSource("w")}#`));
    expect(r).toMatchObject({ max: 3, used: 0, recharge: "long" });
    c = useResource(c, r!.id, 1, reg);
    expect(resources(c, reg).find((x) => x.id === r!.id)?.used).toBe(1);
    c = longRest(c, reg);
    expect(resources(c, reg).find((x) => x.id === r!.id)?.used).toBe(0);
  });
  it("using a consumable lowers the quantity, and the last one leaves", () => {
    const ch = make("fighter", 1);
    let c: typeof ch = { ...ch, inventory: [{ id: "p", name: "Potion", quantity: 2, equipped: false, attuned: false, notes: "", modifiers: [] }] };
    c = consumeItem(c, "p", reg);
    expect(c.inventory[0].quantity).toBe(1);
    c = consumeItem(c, "p", reg);
    expect(c.inventory).toHaveLength(0);
  });
});

import { backgroundGivesNothing } from "./character";

describe("backgrounds that give nothing", () => {
  it("is empty only without features, skills, tools, ability increases and feat", () => {
    expect(backgroundGivesNothing({ features: [], skillProficiencies: [], toolProficiencies: [], abilityOptions: [] })).toBe(true);
    expect(backgroundGivesNothing({ skillProficiencies: ["Stealth"] })).toBe(false);
    expect(backgroundGivesNothing({ featRef: "alert" })).toBe(false);
    expect(reg.all("background").filter((b) => backgroundGivesNothing(b))).toEqual([]);
  });
});

import { missingEntries } from "./campaignTools";

describe("a character whose packs aren't here", () => {
  it("names the class from its id, and tells the GM a pack is missing", () => {
    const ch: Character = { ...newCharacter("Tess"), classes: [{ classRef: "my-book:ember-knight", level: 3 }] };
    expect(nameFromRef("my-book:ember-knight")).toBe("Ember Knight");
    expect(missingEntries(ch, reg)).toEqual(["my-book:ember-knight"]);
    expect(characterIssues(ch, reg, newCampaign("K", "5e-2024")).some((i) => i.text.includes("Ember Knight"))).toBe(true);
    expect(missingEntries(make("wizard", 3), reg)).toEqual([]);
  });
});
