import { describe, expect, it } from "vitest";
import srd51 from "../../packs/srd-5-1/pack.json";
import srd52 from "../../packs/srd-5-2/pack.json";
import { type Campaign, campaignFile, newCampaign, parseCampaignFile, type Scheme, sharedCampaign } from "./campaign";
import { changesSince, newScheme, nextTurnOf, passTime, rollWeather, setWeather, stepBack, stepNow, weatherOn, weatherSince } from "./livingWorld";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { anotherIdea, currentStep, dropTactic, readCreature, savedTactic, saveTactic, suggestTactic, tacticFor, tacticKey } from "./tactics";
import { newWorldCalendar } from "./worldCalendar";

const reg = ContentRegistry.from([Pack.parse(srd52)]);
const reg14 = ContentRegistry.from([Pack.parse(srd51)]);
const creature = (name: string, r = reg) => r.all("creature").find((x) => x.name === name)!;
const day = (d: number, month = 1, year = 1) => ({ year, month, day: d });
const always = () => 1;
const never = (die: number) => die;

const plot = (patch: Partial<Scheme> = {}): Scheme => ({ ...newScheme("The drowned bell", day(1)), id: "bell", steps: ["They find the bell", "They ring it", "The sea answers"], every: 7, ...patch });
const world = (schemes: Scheme[] = [], patch: Partial<Campaign> = {}): Campaign => ({
  ...newCampaign("Test", "5e-2024"),
  worldCalendar: newWorldCalendar(
    "even",
    (n) => `M${n}`,
    (n) => `D${n}`,
    "Moon",
  ),
  tables: [{ id: "w", name: "Weather", category: "weather", rows: [{ text: "Rain", weight: 1 }] }],
  living: { schemes, setbacks: [], weather: [] },
  ...patch,
});
const steps = (c: Campaign) => c.worldCalendar!.events.map((e) => [e.date.day, e.title]);

describe("a world that moves on", () => {
  it("gives each scheme its turns on the days they fall, as private events", () => {
    const c = passTime(world([plot({ entryId: "cult" })]), day(16), reg, always);
    expect(steps(c)).toEqual([
      [8, "They find the bell"],
      [15, "They ring it"],
    ]);
    expect(c.worldCalendar!.events[0]).toMatchObject({ shared: false, entryId: "cult", schemeId: "bell" });
    expect(c.living.schemes[0]).toMatchObject({ done: 2, last: day(15) });
    expect(nextTurnOf(c.worldCalendar!, c.living.schemes[0])).toEqual(day(22));
  });
  it("comes to the same whether days pass one by one or all at once, and never repeats a day", () => {
    let slow = world([plot()]);
    for (let d = 2; d <= 16; d++) slow = passTime(slow, day(d), reg, always);
    expect(steps(slow)).toEqual(steps(passTime(world([plot()]), day(16), reg, always)));
    const again = passTime(passTime(slow, day(3), reg, always), day(16), reg, always);
    expect(again.worldCalendar!.today).toEqual(day(16));
    expect(steps(again)).toEqual(steps(slow));
  });
  it("a failed turn is a setback, a paused or finished scheme gets no turns", () => {
    const failed = passTime(world([plot({ chance: 50 })]), day(9), reg, never);
    expect(failed.living.schemes[0]).toMatchObject({ done: 0, last: day(8) });
    expect(changesSince(failed, day(1)).map((x) => x.kind)).toEqual(["setback"]);
    expect(steps(passTime(world([plot({ paused: true })]), day(30), reg, always))).toEqual([]);
    const over = passTime(world([plot()]), day(1, 6), reg, always);
    expect(steps(over)).toHaveLength(3);
    expect(nextTurnOf(over.worldCalendar!, over.living.schemes[0])).toBeUndefined();
    expect(changesSince(over, day(1)).filter((x) => x.kind === "over")).toMatchObject([{ text: "The sea answers", scheme: "The drowned bell" }]);
  });
  it("the GM can make a step happen, or take one back", () => {
    const c = stepNow(world([plot()]), "bell");
    expect(steps(c)).toEqual([[1, "They find the bell"]]);
    expect(stepBack(c, "bell").living.schemes[0].done).toBe(0);
    expect(stepBack(stepBack(c, "bell"), "bell").living.schemes[0].done).toBe(0);
  });
  it("what changed adds up until it's read: steps, events, holidays and moons", () => {
    const start = world([plot()]);
    const event = { id: "e", title: "Harvest feast", notes: "", yearly: true, shared: true, date: day(5) };
    start.worldCalendar!.events = [event];
    const c = passTime(passTime(start, day(10), reg, always), day(20), reg, always);
    expect(c.living.since).toEqual(day(1));
    expect(changesSince(c, day(1)).map((x) => [x.date.day, x.kind, x.text])).toEqual([
      [5, "holiday", "Harvest feast"],
      [8, "step", "They find the bell"],
      [15, "step", "They ring it"],
      [16, "new", "Moon"],
    ]);
    const read = { ...c, living: { ...c.living, since: undefined } };
    expect(passTime(read, day(21), reg, always).living.since).toEqual(day(20));
  });
  it("every new day gets weather from the chosen table, kept as it was", () => {
    const c = passTime(setWeather(world(), "w", reg, always), day(4), reg, always);
    expect(c.living.weather.map((w) => w.date.day)).toEqual([1, 2, 3, 4]);
    expect(weatherSince(c, day(1))).toEqual([{ text: "Rain", days: 3 }]);
    const sunny = { ...c, tables: [{ ...c.tables[0], rows: [{ text: "Sun", weight: 1 }] }] };
    const back = passTime(passTime(sunny, day(2), reg, always), day(5), reg, always);
    expect(back.living.weather.map((w) => w.text)).toEqual(["Rain", "Rain", "Rain", "Rain", "Sun"]);
    expect(weatherOn(back.worldCalendar!, rollWeather(passTime(back, day(2), reg, always), reg, always).living, day(2))).toBe("Sun");
    expect(setWeather(c, undefined, reg, always).living.weatherTable).toBeUndefined();
  });
  it("a jump of ages stays small", () => {
    const c = passTime(setWeather(world([plot({ every: 1, chance: 1 })]), "w", reg, always), day(1, 1, 900_000), reg, never);
    expect(c.living.weather.length).toBeLessThanOrEqual(400);
    expect(c.living.setbacks.length).toBeLessThanOrEqual(300);
    expect(c.living.schemes[0].last).toEqual(day(1, 1, 900_000));
    expect(changesSince(c, day(1)).length).toBeLessThan(1_000);
  });
  it("never reaches the players", () => {
    const c = saveTactic(setWeather(stepNow(world([plot()]), "bell"), "w", reg, always), { name: "Wolf" }, { opening: "Bite", next: "", hurt: "", hurtAt: 50 });
    c.worldCalendar!.events = c.worldCalendar!.events.map((e) => ({ ...e, shared: true }));
    const shared = sharedCampaign(c);
    expect(shared.living).toEqual({ schemes: [], setbacks: [], weather: [] });
    expect(shared.tactics).toEqual([]);
    expect(shared.worldCalendar!.events).toHaveLength(1);
    const file = campaignFile(c);
    for (const secret of ["The drowned bell", "They ring it", "schemeId", "Bite"]) expect(file).not.toContain(secret);
    expect(parseCampaignFile(file).living.schemes).toEqual([]);
  });
});

describe("tactic cards", () => {
  it("reads how a creature fights from its stat block, in both editions", () => {
    for (const goblin of [readCreature(creature("Goblin Warrior"), reg), readCreature(creature("Goblin", reg14), reg14)])
      expect(goblin).toMatchObject({ attack: "Scimitar", ranged: "Shortbow", slip: "Nimble Escape", hides: true, clever: true, fearless: false });
    expect(readCreature(creature("Mage"), reg).spell).toBe("Cone of Cold");
    expect(readCreature(creature("Mage", reg14), reg14).spell).toBe("Cone of Cold");
    expect(readCreature(creature("Priest"), reg).heal).toBe("Healing Word");
    expect(readCreature(creature("Wolf"), reg)).toMatchObject({ pack: true, instinct: true });
    expect(readCreature(creature("Zombie"), reg).fearless).toBe(true);
    expect(readCreature(creature("Adult Red Dragon"), reg)).toMatchObject({ special: "Fire Breath", escape: "fly", legendary: true });
  });
  it("suggests three steps for every creature, naming only what it has", () => {
    for (const r of [reg, reg14])
      for (const def of r.all("creature"))
        for (let i = 0; i < 4; i++) {
          const p = suggestTactic(def, r, i);
          for (const s of [p.opening, p.next, p.hurt]) expect(s, def.name).toMatch(/^[A-Z][^{}]+\.$/);
          expect(`${p.opening}${p.next}`, def.name).not.toContain("undefined");
        }
  });
  it("different foes get different cards, and another idea is another", () => {
    const [goblin, wolf, zombie] = ["Goblin Warrior", "Wolf", "Zombie"].map((n) => suggestTactic(creature(n), reg));
    expect(new Set([goblin.opening, wolf.opening, zombie.opening]).size).toBe(3);
    const other = anotherIdea(creature("Wolf"), reg, wolf);
    expect(other).not.toEqual(wolf);
    expect(anotherIdea(creature("Wolf"), reg, other)).not.toEqual(other);
  });
  it("the step that counts follows the round and the hit points", () => {
    const p = suggestTactic(creature("Wolf"), reg);
    expect(currentStep(p, { hp: 11, hpMax: 11 }, 1)).toBe("opening");
    expect(currentStep(p, { hp: 6, hpMax: 11 }, 2)).toBe("next");
    expect(currentStep(p, { hp: 5, hpMax: 11 }, 1)).toBe("hurt");
    expect(currentStep(p, {}, 3)).toBe("next");
  });
  it("the GM's card counts for every copy; someone in the world can have their own", () => {
    const ref = creature("Wolf").ref;
    const plan = { opening: "Howl.", next: "Bite.", hurt: "Run.", hurtAt: 30 };
    let c = saveTactic(newCampaign("Test", "5e-2024"), { name: "Wolf 1", creatureRef: ref }, plan);
    const greyfur = { name: "Greyfur", creatureRef: ref, entryId: "greyfur" };
    expect(tacticFor(c, { name: "Wolf 2", creatureRef: ref }, reg)).toMatchObject(plan);
    expect(tacticFor(c, greyfur, reg)).toMatchObject(plan);
    c = saveTactic(c, greyfur, { ...plan, opening: "Wait." });
    expect(tacticFor(c, greyfur, reg)?.opening).toBe("Wait.");
    expect(tacticFor(c, { name: "Wolf 2", creatureRef: ref }, reg)?.opening).toBe("Howl.");
    expect(savedTactic(dropTactic(c, greyfur), greyfur)?.opening).toBe("Howl.");
    expect(tacticFor(c, { name: "A stranger" }, reg)).toBeUndefined();
    expect(tacticKey({ name: "Thug 3" })).toBe(tacticKey({ name: "Thug" }));
  });
});
