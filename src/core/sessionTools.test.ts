import { describe, expect, it } from "vitest";
import srd52 from "../../packs/srd-5-2/pack.json";
import { type Campaign, campaignFile, joinCampaign, newCampaign, parseCampaignFile, sharedCampaign } from "./campaign";
import { encounterFromCombat, endCombat, loadEncounter, nextTurn, startCombat } from "./campaignTools";
import { type Character, newCharacter } from "./character";
import { choosePlan, finishDowntime, openDowntime, planFor, writeResult } from "./downtime";
import { comingUp, eventsAt } from "./fightEvents";
import { newScheme, passTime, stepNow } from "./livingWorld";
import { LoreEntry } from "./lore";
import { campaignNews } from "./notifications";
import { draftRecap, likelyFaces } from "./prepare";
import { ContentRegistry } from "./registry";
import { addRumours, draftRumours, tellRumour } from "./rumours";
import { Pack } from "./schema";
import { secretState, secretsInDanger } from "./secrets";
import { addDeed, chanceOf, priceShare, scoreOf, shopForPlayers, watchStanding } from "./standing";
import { arrived, daysFor, foodCarried, placesOn, travelDay, travelMaps, travelOn, wayLength } from "./travel";
import { newWorldCalendar } from "./worldCalendar";

const reg = ContentRegistry.from([Pack.parse(srd52)]);
const day = (d: number, month = 1, year = 1) => ({ year, month, day: d });
const low = () => 1;
const high = (die: number) => die;
const entry = (id: string, patch: Partial<LoreEntry> = {}) => LoreEntry.parse({ id, typeId: "x", name: id, ...patch });
const PNG = "data:image/png;base64,iVBORw0KGgo=";

const world = (patch: Partial<Campaign> = {}): Campaign => ({
  ...newCampaign("Test", "5e-2024"),
  worldCalendar: newWorldCalendar(
    "even",
    (n) => `M${n}`,
    (n) => `D${n}`,
    "Moon",
  ),
  ...patch,
});
const hero = (name: string, patch: Partial<Character> = {}): Character => ({ ...newCharacter(name, "5e-2024"), id: name, ...patch });
const plot = { ...newScheme("The bell", day(1)), id: "bell", entryId: "Cult", steps: ["They find the bell.", "They ring it."], every: 7 };

describe("rumours", () => {
  it("each step of a scheme starts three: one true, one partly, one false", () => {
    const c = passTime(world({ living: { schemes: [plot], setbacks: [], weather: [] } }), day(9), reg, low);
    expect(c.rumours.map((r) => r.truth)).toEqual(["true", "partly", "false"]);
    expect(c.rumours[0]).toMatchObject({ told: false, date: day(8) });
    expect(c.rumours[0].text).toContain("They find the bell");
    expect(stepNow(c, "bell", low).rumours).toHaveLength(6);
  });
  it("every pick of the dice gives a text, with and without known names", () => {
    for (const names of [[], ["Ana"]]) for (const roll of [low, high]) for (const r of draftRumours("X.", names, roll)) expect(r.text.length).toBeGreaterThan(5);
  });
  it("players hear only what's told, and never how true it is", () => {
    let c = addRumours(world(), draftRumours("The mill burns", [], low));
    expect(sharedCampaign(c).handouts).toEqual([]);
    c = tellRumour(tellRumour(c, c.rumours[2].id), c.rumours[0].id);
    expect(c.handouts).toHaveLength(1);
    expect(c.handouts[0].body.split("\n")).toEqual([`- ${c.rumours[0].text}`, `- ${c.rumours[2].text}`]);
    expect(tellRumour(c, c.rumours[0].id)).toBe(c);
    const seen = JSON.stringify(sharedCampaign(c));
    expect(seen).not.toContain(c.rumours[1].text);
    expect(seen).not.toContain('"truth"');
  });
});

describe("standing", () => {
  const liked = (n: number) => addDeed(watchStanding(world(), "Cult"), "Cult", n, "Saved them");
  it("adds deeds up, from -10 to 10", () => {
    expect(scoreOf(liked(4), "Cult")).toBe(4);
    expect(scoreOf(addDeed(addDeed(liked(4), "Cult", 20), "Cult", -1), "Cult")).toBe(9);
    expect(liked(4).standings[0].deeds).toMatchObject([{ change: 4, why: "Saved them", date: day(1) }]);
  });
  it("sways a scheme only when asked, and never past sure or below barely", () => {
    expect(chanceOf(liked(4), plot)).toBe(75);
    expect(chanceOf(liked(4), { ...plot, swayed: true })).toBe(55);
    expect(chanceOf(liked(-10), { ...plot, swayed: true })).toBe(100);
    expect(chanceOf(liked(10), { ...plot, swayed: true, chance: 25 })).toBe(1);
  });
  it("moves prices for players, who never see whose shop it is", () => {
    const shop = {
      id: "s",
      name: "S",
      description: "",
      open: true,
      buys: 50,
      deals: [],
      entryId: "Cult",
      items: [
        { id: "i", name: "Rope", notes: "", priceCp: 100 },
        { id: "j", name: "Air", notes: "", priceCp: 0 },
      ],
    };
    expect(priceShare(liked(-2), shop)).toBe(110);
    const seen = shopForPlayers(liked(2), shop);
    expect(seen.items.map((x) => x.priceCp)).toEqual([90, 0]);
    expect(seen).not.toHaveProperty("entryId");
    expect(sharedCampaign({ ...liked(2), shops: [shop] }).shops[0]).toEqual(seen);
  });
});

describe("secrets", () => {
  const clue = (id: string, state: "hidden" | "found" | "lost" = "hidden") => ({ id, text: id, state });
  it("warns when one clue or none is left to find", () => {
    const s = { id: "s", title: "Who", solved: false, clues: [clue("a"), clue("b"), clue("c", "found")] };
    expect(secretState(s)).toBe("fine");
    expect(secretState({ ...s, clues: [clue("a"), clue("b", "lost")] })).toBe("thin");
    expect(secretState({ ...s, clues: [clue("a", "lost")] })).toBe("stuck");
    expect(secretState({ ...s, solved: true, clues: [] })).toBe("solved");
    expect(secretsInDanger({ secrets: [s, { ...s, id: "t", clues: [] }] }).map((x) => x.id)).toEqual(["t"]);
  });
});

describe("fights that change", () => {
  const member = (name: string, patch = {}) => ({ id: name, name, count: 1, notes: "", hpMax: 11, ...patch });
  const fight = (): Campaign => ({
    ...world(),
    encounters: [
      {
        id: "f",
        name: "Bridge",
        notes: "",
        party: true,
        members: [member("Wolf", { count: 2 }), member("Ogre", { joins: 3 }), member("Wolf", { id: "late", count: 2, joins: 2 })],
        events: [{ id: "e", round: 2, every: 2, text: "The bridge sways" }],
      },
    ],
  });
  const names = (c: Campaign) => c.combat!.combatants.map((x) => x.name);
  const round = (c: Campaign) => {
    let next = c;
    const now = c.combat!.round;
    while (next.combat!.round === now) next = nextTurn(next);
    return next;
  };
  it("reinforcements join at their round, under names of their own and without initiative", () => {
    let c = startCombat(loadEncounter(fight(), "f", []));
    expect(names(c)).toEqual(["Wolf 1", "Wolf 2"]);
    expect(comingUp(c.combat!)).toMatchObject({ round: 2, foes: ["Wolf 1", "Wolf 2"], events: [{ text: "The bridge sways" }] });
    c = round(c);
    expect(names(c)).toEqual(["Wolf 1", "Wolf 2", "Wolf 3", "Wolf 4"]);
    expect(c.combat!.combatants[3]).toMatchObject({ joined: 2, hp: 11 });
    expect(c.combat!.combatants[3].initiative).toBeUndefined();
    c = round(c);
    expect(names(c)).toContain("Ogre");
    expect(new Set(c.combat!.combatants.map((x) => x.id)).size).toBe(5);
    expect(c.combat!.waves).toEqual([]);
  });
  it("events come at their round, and again when they repeat", () => {
    const combat = { round: 5, events: [{ id: "e", round: 2, every: 2, text: "sway" }] };
    expect([1, 2, 3, 4].map((n) => eventsAt(combat, n).length)).toEqual([0, 1, 0, 1]);
    expect(comingUp(combat)?.round).toBe(6);
    expect(comingUp({ round: 2, events: [{ id: "x", round: 2, text: "once" }] })).toBeUndefined();
  });
  it("loaded during a fight, its rounds count from now", () => {
    let c = round(round(startCombat({ ...fight(), combat: undefined }, [{ id: "t", name: "Tess", conditions: [], conditionEnds: {}, notes: "" }])));
    c = loadEncounter(c, "f", []);
    expect(c.combat!.waves!.map((w) => w.round)).toEqual([5, 4]);
    expect(c.combat!.events![0].round).toBe(4);
  });
  it("saves what's still to come with the fight, and forgets it when the fight ends", () => {
    const c = startCombat(loadEncounter(fight(), "f", []));
    const saved = encounterFromCombat(c, "Again");
    const e = saved.campaign.encounters.find((x) => x.id === saved.id)!;
    expect(e.members.filter((m) => m.joins).map((m) => m.joins)).toHaveLength(3);
    expect(e.events).toHaveLength(1);
    expect(endCombat(c).combat).toMatchObject({ active: false, events: undefined, waves: undefined });
  });
  it("players are told nothing of what's coming", () => {
    const c = startCombat(loadEncounter(fight(), "f", []));
    expect(JSON.stringify(sharedCampaign(c))).not.toMatch(/sways|Ogre/);
    expect(JSON.stringify(sharedCampaign(loadEncounter(fight(), "f", [])))).not.toMatch(/sways|Ogre/);
  });
});

describe("travel", () => {
  const map = entry("Map", {
    image: PNG,
    pins: [
      { id: "a", x: 0, y: 0, label: "", entryId: "Mill", reveal: { mode: "inherit" } },
      { id: "b", x: 30, y: 80, label: "", entryId: "Coast", reveal: { mode: "inherit" } },
      { id: "p", x: 1, y: 1, label: "Tess", characterId: "Tess", reveal: { mode: "inherit" } },
    ],
    map: { ...LoreEntry.parse({ id: "q", typeId: "x", name: "q", map: {} }).map!, width: 200, unit: "miles", perDay: 24 },
  });
  const c = (patch: Partial<Campaign> = {}): Campaign => {
    const base = world({ party: [hero("Tess")], tables: [{ id: "road", name: "Road", category: "encounter", rows: [{ text: "Bandits", weight: 1 }] }], ...patch });
    return { ...base, lore: { ...base.lore, entries: [map, entry("Mill"), entry("Coast")] } };
  };
  it("measures the way with the picture's shape, and counts the days", () => {
    const entries = c().lore.entries;
    expect(travelMaps(entries)).toEqual([map]);
    const [coast, mill] = placesOn(map, entries);
    expect([coast.name, mill.name]).toEqual(["Coast", "Mill"]);
    // 30 across and 80 × 0.5 down: 50 % of 200 miles.
    expect(wayLength(map, { from: mill, to: coast }, 0.5)).toBe(100);
    expect(daysFor(100, 24)).toBe(5);
    expect(daysFor(48, 24)).toBe(2);
    expect(daysFor(1, 24)).toBe(1);
  });
  it("passes a day at a time in the calendar, and moves the party's pins there at the end", () => {
    let t = c({ journey: { from: "Mill", to: "Coast", toId: "Coast", days: 2, chance: 0, log: [] } });
    t = travelDay(t, reg, low);
    expect(t.worldCalendar!.today).toEqual(day(2));
    expect(arrived(t.journey!)).toBe(false);
    t = travelDay(t, reg, low);
    expect(t.journey!.log.map((d) => d.date)).toEqual([day(2), day(3)]);
    expect(t.lore.entries[0].pins.find((p) => p.characterId === "Tess")).toMatchObject({ x: 31.5, y: 81.5 });
    expect(travelDay(t, reg, low)).toBe(t);
  });
  it("travels on until something happens, also without a calendar", () => {
    const j = { from: "", to: "", days: 5, chance: 50, table: "road", log: [] };
    expect(travelOn(c({ journey: j }), reg, low).journey!.log).toMatchObject([{ met: [{ text: "Bandits" }] }]);
    const quiet = travelOn(c({ journey: j, worldCalendar: undefined }), reg, high).journey!;
    expect(quiet.log).toEqual([{}, {}, {}, {}, {}]);
  });
  it("counts rations, by the pack's name or the player's", () => {
    const item = { quantity: 5, equipped: false, attuned: false, notes: "", modifiers: [] };
    const ref = reg.all("item").find((x) => /^rations/i.test(x.name))!.ref;
    expect(
      foodCarried(
        [
          hero("Tess", {
            inventory: [
              { ...item, id: "1", ref, name: "" },
              { ...item, id: "2", name: "Dry rations" },
              { ...item, id: "3", name: "Decorations" },
            ],
          }),
        ],
        reg,
      ),
    ).toBe(10);
  });
});

describe("downtime", () => {
  const start = () => {
    const c = openDowntime(world({ party: [hero("Tess"), hero("Bo")] }), 5, ["Craft", "Rest"]);
    return { ...c, party: [choosePlan(c.party[0], c.downtime!, "Craft", "A bow"), c.party[1]] };
  };
  it("a choice can be changed or taken back", () => {
    const c = start();
    expect(planFor(c.downtime, c.party[0])).toMatchObject({ activity: "Craft", note: "A bow" });
    expect(choosePlan(c.party[0], c.downtime!, "Rest", "").downtime).toHaveLength(1);
    expect(choosePlan(c.party[0], c.downtime!, "", "").downtime).toEqual([]);
  });
  it("players get the results and the gold only once the days are over, and once", () => {
    const c = writeResult(start(), "Bo", { text: "Won at cards", gp: 12 });
    const early = passTime(c, day(5), reg, low);
    expect(early.downtime!.done).toBe(false);
    expect(JSON.stringify(sharedCampaign(early))).not.toContain("Won at cards");
    const over = passTime(early, day(6), reg, low);
    expect(sharedCampaign(over).downtime!.results).toEqual([
      { characterId: "Tess", text: "It went as hoped.", gp: 0 },
      { characterId: "Bo", text: "Won at cards", gp: 12 },
    ]);
    expect(over.gifts).toMatchObject([{ characterId: "Bo", gp: 12 }]);
    expect(finishDowntime(over)).toBe(over);
  });
  it("tells the player of the free days, and of how they went", () => {
    const player = (c: Campaign): Campaign => ({ ...sharedCampaign(c), role: "player" });
    const before = player(world());
    const open = player(start());
    const bo = [hero("Bo")];
    expect(campaignNews(before, open, bo).map((n) => [n.kind, n.n])).toEqual([["downtime", 5]]);
    expect(campaignNews(open, open, bo)).toEqual([]);
    const over = player(passTime(writeResult(start(), "Bo", { text: "Fine" }), day(6), reg, low));
    expect(campaignNews(open, over, bo).map((n) => n.kind)).toEqual(["results"]);
    expect(joinCampaign(open, over).downtime!.done).toBe(true);
  });
});

describe("preparing", () => {
  const session = {
    id: "s",
    date: "2026-12-20",
    title: "One",
    notes: "# Night\n- They met **Old Mara** at the mill. She lied.\nThe bell rang!\n\n## Party recap\n\n**Tess** (Wizard 3)\n- Hit points: 3/20\n\n## After\nThey slept.",
  };
  it("suggests who the notes name and who is behind a scheme that moved", () => {
    let c = world({ sessions: [session], living: { schemes: [plot], setbacks: [], weather: [] } });
    c = { ...c, lore: { ...c.lore, entries: [entry("Old Mara"), entry("Cult"), entry("Nobody")] } };
    expect(likelyFaces(c).map((e) => e.name)).toEqual(["Old Mara"]);
    c = passTime(c, day(9), reg, low);
    expect(likelyFaces(c).map((e) => e.name)).toEqual(["Old Mara", "Cult"]);
    expect(likelyFaces({ ...c, prep: { entryIds: ["Cult"], todo: [] } }).map((e) => e.name)).toEqual(["Old Mara"]);
  });
  it("drafts the story from the notes, without the party's numbers or hidden quests", () => {
    const quest = (title: string, hidden: boolean) => ({ id: title, kind: "quest" as const, title, body: "", to: [], status: "open" as const, hidden, updatedAt: "" });
    const c = world({ sessions: [session], handouts: [quest("Find the bell", false), quest("Betrayal", true)] });
    expect(draftRecap(c, session).split("\n")).toEqual(["They met Old Mara at the mill.", "The bell rang!", "They slept.", "Still to do: Find the bell"]);
  });
});

it("nothing of the GM's leaves with the campaign file", () => {
  const c = world({
    prep: { entryIds: ["SECRET"], todo: [{ id: "t", text: "SECRET", done: false }] },
    rumours: draftRumours("SECRET", [], low),
    standings: [{ entryId: "SECRET", score: 1, deeds: [] }],
    secrets: [{ id: "s", title: "SECRET", solved: false, clues: [] }],
    journey: { from: "SECRET", to: "", days: 1, chance: 0, log: [] },
    sessions: [{ id: "s", date: "2026-12-20", title: "", notes: "", recap: "SECRET" }],
    display: { show: "recap", id: "SECRET", label: "" },
  });
  expect(campaignFile(c)).not.toContain("SECRET");
  expect(parseCampaignFile(campaignFile(c))).toMatchObject({ rumours: [], secrets: [], standings: [], prep: { entryIds: [], todo: [] } });
});
