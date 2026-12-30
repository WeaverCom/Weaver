import { afterAll, describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { setLocale } from "../i18n";
import { sampleCampaign } from "../ui/sampleCampaign";
import { canHandOut, checkAdventure, findAdventures, makeAdventure, packsNeeded, startAdventure, type Adventure } from "./adventure";
import { newManifest, validatePack } from "./authoring";
import { Campaign, sharedCampaign } from "./campaign";
import { importPack, PackImportError } from "./importPack";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { addScene, currentScene, giveHandout, moveScene, removeScene, sceneParts, updateScene } from "./scenes";

globalThis.document ??= { documentElement: {} } as Document;
const core = Pack.parse(srd);
const reg = ContentRegistry.from([core]);
const RULES = "5e-2024";
const text = { id: "bell", name: "The Bell", description: "Fog.", levels: { min: 1, max: 1 } };
const CORE = [{ id: "srd-5-2", private: false }];
afterAll(() => setLocale("en"));

/** A campaign in the middle of being played, connected, with a secret of its own in every corner. */
function played(): Campaign {
  const c = sampleCampaign(() => reg);
  const [a, b] = c.party;
  return Campaign.parse({
    ...c,
    link: { kind: "firebase", apiKey: "AIza-secret-key", projectId: "my-own-project", key: "campaign-key-secret", dmKey: "a".repeat(64) },
    keys: { [a.id]: "device-key-secret" },
    sessions: [{ id: "s", date: "2026-12-01", title: "First", notes: "note-secret" }],
    zero: { tone: "Eerie", expectations: "", limits: [{ id: "l", text: "limit-secret", kind: "line" }] },
    lockOverrides: { [a.id]: "locked" },
    scenes: c.scenes.map((s) => ({ ...s, done: true })),
    rumours: c.rumours.map((r) => ({ ...r, told: true })),
    handouts: [...c.handouts, { id: "h", title: "For one", body: "x", to: [b.id], updatedAt: c.updatedAt }],
    party: c.party.map((p) => ({
      ...p,
      nickname: "nick-secret",
      campaignNotes: "",
      story: { ...p.story, campaignNotes: "diary-secret", backstory: "Born at sea." },
      play: { ...p.play, hpCurrent: 1 },
    })),
  });
}
const adventure = (c = played(), heroes: string[] = [], packs = CORE) => {
  const pack = Pack.parse({ manifest: { ...newManifest("bell", "The Bell", c.ruleset), authors: ["Me"] }, content: [makeAdventure(c, text, packs, heroes)] });
  return { pack, a: pack.content[0] as Adventure };
};

describe("making an adventure", () => {
  it("takes what was prepared, as if nobody had played it, and nothing of the people who did", () => {
    const c = played();
    const { a, pack } = adventure(c, [c.party[0].id]);
    const file = JSON.stringify(pack);
    expect(file).not.toMatch(/-secret|my-own-project|a{64}/);
    expect(file).not.toContain(c.id);
    const next = startAdventure(a, RULES);
    expect(next.scenes.map((s) => s.title)).toEqual(c.scenes.map((s) => s.title));
    expect(next.scenes.some((s) => s.done)).toBe(false);
    expect(next.rumours.some((r) => r.told)).toBe(false);
    expect(next.lore.entries).toHaveLength(c.lore.entries.length);
    expect(next.encounters).toEqual(c.encounters);
    expect(next.worldCalendar).toEqual(c.worldCalendar);
    expect(next.sessions).toEqual([]);
    expect(next.link).toBeUndefined();
    expect(next.role).toBe("dm");
    expect(validatePack(pack, [core]).errors).toEqual([]);
  });
  it("hands out only the chosen heroes, whole and rested, with ids of their own each time", () => {
    const c = played();
    const [first, , rogue] = c.party;
    const { a } = adventure(c, [first.id, rogue.id]);
    const [x, y] = [startAdventure(a, RULES), startAdventure(a, RULES)];
    expect(x.party.map((p) => p.name)).toEqual([first.name, rogue.name]);
    expect(x.party[0].play.hpCurrent).toBeUndefined();
    expect(x.party[0].story.backstory).toBe("Born at sea.");
    expect(x.party.every((p) => p.campaignId === x.id)).toBe(true);
    const ids = [...x.party, ...y.party, ...c.party].map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    // What only the rogue knows is still only the rogue's.
    const girl = (k: Campaign) => k.lore.entries.find((e) => e.reveal.mode === "characters");
    expect(girl(x)?.reveal).toEqual({ mode: "characters", ids: [x.party[1].id] });
    expect(startAdventure(a, RULES, { heroes: false }).party).toEqual([]);
  });
  it("hides what was for someone who doesn't come along, instead of showing it to everyone", () => {
    const { a } = adventure();
    const next = startAdventure(a, RULES);
    expect(next.lore.entries.some((e) => e.reveal.mode === "characters")).toBe(false);
    expect(next.lore.entries.find((e) => e.name === "The girl on the pier")?.reveal).toEqual({ mode: "hidden" });
    expect(next.handouts.find((h) => h.title === "For one")).toMatchObject({ hidden: true, to: [] });
  });
  it("leaves private packs at home: names stay, what points into them goes", () => {
    const c = played();
    const secret = { id: "local-book", private: true };
    const withOwn: Campaign = {
      ...c,
      rules: { ...c.rules, allowedPacks: ["local-book", "srd-5-2"], packNames: { "local-book": "My Book", "srd-5-2": "Core" }, entries: { "local-book:ember": "forbid" as never } },
      pinned: ["local-book:charm", "srd-5-2:blinded"],
      tactics: [{ key: "local-book:creature-x", opening: "o", next: "n", hurt: "h", hurtAt: 50 }],
      encounters: [{ ...c.encounters[0], members: [{ id: "m", name: "Beast", creatureRef: "local-book:creature-x", count: 1, hpMax: 9, notes: "" }] }],
      party: [{ ...c.party[0], feats: [{ ref: "local-book:lucky", slot: "x", increases: {} }] }],
    };
    expect(canHandOut(withOwn.party[0], [...CORE, secret])).toBe(false);
    const { a, pack } = adventure(withOwn, [withOwn.party[0].id], [...CORE, secret]);
    expect(JSON.stringify(pack)).not.toContain("local-book");
    expect(JSON.stringify(pack)).not.toContain("My Book");
    expect(startAdventure(a, RULES).encounters[0].members[0]).toMatchObject({ name: "Beast", hpMax: 9 });
    expect(startAdventure(a, RULES).pinned).toEqual(["srd-5-2:blinded"]);
    expect(packsNeeded(a)).toEqual(["srd-5-2"]);
  });
});

describe("reading an adventure from someone else", () => {
  const bytes = (x: unknown) => new TextEncoder().encode(JSON.stringify(x));
  it("opens as a pack and can be started", async () => {
    const { pack } = adventure();
    const r = await importPack(bytes(pack), "bell.json");
    const [found] = findAdventures([
      { pack: core, enabled: true },
      { pack: r.pack, enabled: true },
    ]);
    expect(found).toMatchObject({ ref: "bell:bell", ruleset: RULES, author: "Me", missing: [] });
    expect(findAdventures([{ pack: r.pack, enabled: true }])[0].missing).toEqual(["srd-5-2"]);
    expect(findAdventures([{ pack: r.pack, enabled: false }])).toEqual([]);
  });
  it("never takes a connection, keys, a role or someone else's records from the file", () => {
    const { a } = adventure();
    const evil: Adventure = {
      ...a,
      campaign: {
        ...a.campaign,
        id: "chosen-id",
        role: "player",
        link: { kind: "firebase", apiKey: "AIza-attacker", projectId: "attacker-project" },
        keys: { x: "y" },
        ledger: [{ bad: true }],
        sessions: "not even a list",
        display: { show: "rolls" },
      },
    };
    const c = startAdventure(evil, RULES);
    expect(JSON.stringify(c)).not.toMatch(/attacker|chosen-id/);
    expect(c).toMatchObject({ role: "dm", keys: {}, sessions: [], ledger: [], display: { show: "auto" } });
  });
  it("refuses one that can't be read, from a newer Weaver, or with heroes of other rules", async () => {
    const { a, pack } = adventure(played(), []);
    expect(checkAdventure({ ...a, campaign: { ...a.campaign, scenes: "no" } }, RULES)[0]).toMatch(/scenes/);
    expect(checkAdventure({ ...a, campaign: { ...a.campaign, v: 999 } }, RULES)[0]).toMatch(/newer/);
    const c = played();
    const other = { ...adventure(c, [c.party[0].id]).a };
    expect(checkAdventure(other, "5e-2014")).toHaveLength(1);
    const broken = { ...pack, content: [{ ...a, campaign: { ...a.campaign, scenes: "no" } }] };
    await expect(importPack(bytes(broken), "bell.json")).rejects.toThrow(PackImportError);
  });
});

describe("scenes", () => {
  it("are followed in order, moved, and never leave the GM", () => {
    let c = sampleCampaign(() => reg);
    const titles = () => c.scenes.map((s) => s.title);
    const [one, two] = c.scenes;
    expect(currentScene(c)).toBe(one);
    c = updateScene(c, one.id, { done: true });
    expect(currentScene(c)?.id).toBe(two.id);
    c = moveScene(c, two.id, -1);
    expect(titles().slice(0, 2)).toEqual([two.title, one.title]);
    expect(moveScene(c, two.id, -1)).toBe(c);
    const r = addScene(c, " The end ");
    expect(r.campaign.scenes.at(-1)).toMatchObject({ id: r.id, title: "The end", done: false });
    expect(removeScene(r.campaign, r.id).scenes).toHaveLength(5);
    expect(JSON.stringify(sharedCampaign(c))).not.toContain(one.read.slice(0, 30));
  });
  it("bring in people, fights and handouts, and forgive what was deleted", () => {
    const c = sampleCampaign(() => reg);
    const talk = c.scenes[2];
    const [page] = sceneParts(c, talk).handouts;
    expect(page.hidden).toBe(true);
    expect(sharedCampaign(c).handouts).toEqual([]);
    expect(sharedCampaign(giveHandout(c, page.id)).handouts.map((h) => h.id)).toEqual([page.id]);
    expect(sceneParts(c, c.scenes[3]).fights[0].name).toBe("The Choir at low tide");
    expect(sceneParts({ ...c, handouts: [], lore: { ...c.lore, entries: [] } }, talk)).toEqual({ entries: [], fights: [], handouts: [] });
  });
});
