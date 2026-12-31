import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { makeAdventure, startAdventure, type Adventure } from "./adventure";
import { newManifest } from "./authoring";
import { type Campaign, joinCampaign, newCampaign, sharedCampaign } from "./campaign";
import { type Character, newCharacter } from "./character";
import { answerShare, askToShare, mayGo, mustAnswer, permissionOf, personalWords, wasAsked } from "./lending";
import { copyForCampaign } from "./notebook";
import { campaignNews } from "./notifications";
import { COMMUNITY_LIST } from "./registryClient";
import { Pack } from "./schema";
import { namesLeft, nextVersion, packsAlong, stayingHome, submissionFile, submissionLink, type PackHere } from "./shareCampaign";

const TERMS = "CC-BY-4.0";
const nobody = new Set<string>();
const hero = (id: string, name: string, more: Partial<Character> = {}): Character => ({ ...newCharacter(name), id, campaignId: "c", ...more });
const mira = hero("mira", "Mira Vale", { story: { ...newCharacter("x").story, backstory: "Born at sea." } });
const base = (party: Character[], more: Partial<Campaign> = {}): Campaign => ({ ...newCampaign("Tuesday", "5e-2024"), id: "c", party, ...more });
const at = (h: number) => `2027-01-05T${String(h).padStart(2, "0")}:00:00.000Z`;

describe("asking a player whether their hero may go along", () => {
  const c = askToShare(base([mira]), ["mira"], TERMS, at(1));
  /** The campaign as the player has it: what the GM shares, joined. */
  const theirs = joinCampaign({ ...base([]), role: "player" }, sharedCampaign(c));

  it("reaches the player, and the answer counts on the GM's device", () => {
    expect(permissionOf(base([mira]), mira, nobody, TERMS)).toBe("unasked");
    expect(permissionOf(c, mira, nobody, TERMS)).toBe("waiting");
    expect(mustAnswer(theirs, mira)).toBe(true);
    const yes = answerShare(theirs, mira, true, at(2));
    expect(mustAnswer(theirs, yes)).toBe(false);
    expect(permissionOf(c, yes, nobody, TERMS)).toBe("yes");
    const no = answerShare(theirs, yes, false, at(3));
    expect(permissionOf(c, no, nobody, TERMS)).toBe("no");
    expect(wasAsked(theirs, no)).toBe(true);
    expect(mayGo("yes") && !mayGo("no") && !mayGo("waiting") && !mayGo("changed") && !mayGo("unasked")).toBe(true);
  });
  it("holds for what was read and its terms, not for a level or a wound", () => {
    const yes = answerShare(theirs, mira, true, at(2));
    const played = { ...yes, xp: 900, play: { ...yes.play, hpCurrent: 1 }, updatedAt: at(5) };
    expect(permissionOf(c, played, nobody, TERMS)).toBe("yes");
    expect(permissionOf(c, { ...yes, story: { ...yes.story, backstory: "Born at sea. My real name is another." } }, nobody, TERMS)).toBe("changed");
    expect(permissionOf(c, { ...yes, appearance: { ...yes.appearance, portrait: "data:image/png;base64,AAAA" } }, nobody, TERMS)).toBe("changed");
    expect(permissionOf(c, yes, nobody, "CC-BY-SA-4.0")).toBe("changed");
  });
  it("isn't taken along to another campaign", () => {
    const yes = answerShare(theirs, mira, true, at(2));
    expect(permissionOf({ ...c, id: "other", shareAsk: undefined }, yes, nobody, TERMS)).toBe("unasked");
    expect(copyForCampaign(yes, "other").lent).toBeUndefined();
  });
  it("asking someone else keeps the first question open, and an answer given stays", () => {
    const toren = hero("toren", "Toren");
    const both = base([mira, toren]);
    const second = askToShare(askToShare(both, ["mira"], TERMS), ["toren"], TERMS);
    expect(second.shareAsk?.to).toEqual(["mira", "toren"]);
    const yes = answerShare(theirs, mira, true);
    const later = askToShare({ ...c, party: [yes, toren] }, ["toren"], TERMS);
    expect(later.shareAsk?.to).toEqual(["toren"]);
    expect(permissionOf(later, yes, nobody, TERMS)).toBe("yes");
  });
  it("isn't needed for the GM's own, nor for a ready hero nobody made theirs", () => {
    expect(permissionOf(base([mira]), mira, new Set(["mira"]), TERMS)).toBe("mine");
    const adventure = { ...makeAdventure(base([{ ...mira, classes: [{ classRef: "srd-5-2:bard", level: 1 }] as never }]), { id: "a", name: "A", description: "" }, [], ["mira"]) } as Adventure;
    const started = startAdventure(adventure, "5e-2024");
    const [ready] = started.party;
    expect(permissionOf(started, ready, nobody, TERMS)).toBe("ready");
    expect(permissionOf(started, { ...ready, story: { ...ready.story, goals: "Find my sister." } }, nobody, TERMS)).toBe("unasked");
    expect(sharedCampaign(started).readyHeroes).toEqual({});
  });
  it("shows every word that leaves with the hero, and none that doesn't", () => {
    const full: Character = {
      ...mira,
      nickname: "Crow",
      custom: { ...mira.custom, notes: "note-secret", features: [{ name: "Sea legs", description: "Never seasick.", source: "Custom" }] },
      story: { ...mira.story, campaignNotes: "diary-secret", sections: [{ id: "s", title: "Fears", text: "Deep water." }] },
    };
    const words = JSON.stringify(personalWords(full));
    for (const x of ["Mira Vale", "Born at sea.", "Fears", "Deep water.", "Sea legs", "Never seasick."]) expect(words).toContain(x);
    for (const x of ["Crow", "note-secret", "diary-secret"]) expect(words).not.toContain(x);
  });
  it("is told to the player once, and the answer to the GM", () => {
    const before: Campaign = { ...theirs, shareAsk: undefined };
    expect(campaignNews(before, theirs, [mira]).map((n) => n.kind)).toEqual(["share"]);
    expect(campaignNews(theirs, theirs, [mira])).toEqual([]);
    const yes = answerShare(theirs, mira, true, at(2));
    expect(campaignNews(c, { ...c, party: [yes] }, []).map((n) => n.kind)).toEqual(["lent"]);
    expect(campaignNews({ ...c, party: [yes] }, { ...c, party: [{ ...yes, xp: 5 }] }, [])).toEqual([]);
  });
});

describe("what goes along", () => {
  const pack = (id: string, dependencies: Record<string, string> = {}, license = "CC0-1.0") => Pack.parse({ manifest: { ...newManifest(id, id), dependencies, license }, content: [] });
  const here = (p: Pack, source: PackHere["source"], url?: string): PackHere => ({ pack: p, source, ...(url ? { registry: { url } } : {}) });

  it("the GM's own packs with what they need; other people's only when the list has them", () => {
    const packs = [
      here(pack("srd-5-2"), "bundled"),
      here(pack("mine", { "srd-5-2": "0.1.0", deeper: "1.0.0" }), "authored"),
      here(pack("deeper", { mine: "1.0.0", friend: "1.0.0" }), "authored"),
      here(pack("friend"), "imported"),
      here(pack("listed"), "imported", COMMUNITY_LIST),
      here(pack("listed-before"), "imported", "https://weavercom.github.io/registry/index.json"),
      here(pack("elsewhere"), "imported", "https://hub.test/index.json"),
      here(pack("secret", {}, "Private"), "authored"),
    ];
    const r = packsAlong({ mine: "1.0.0", listed: "1.0.0", "listed-before": "1.0.0" }, packs);
    expect([r.own.map((p) => p.manifest.id), r.stuck]).toEqual([["mine", "deeper"], ["friend"]]);
    expect(packsAlong({ elsewhere: "1.0.0", secret: "1.0.0", gone: "1.0.0" }, packs)).toEqual({ own: [], stuck: ["elsewhere", "secret", "gone"] });
  });
  it("is one file, a folder for each pack", () => {
    const files = unzipSync(submissionFile([pack("a"), pack("b")]));
    expect(Object.keys(files)).toEqual(["a/pack.json", "b/pack.json"]);
    expect(Pack.parse(JSON.parse(strFromU8(files["a/pack.json"]))).manifest.id).toBe("a");
    const link = new URL(submissionLink(pack("a")));
    expect([link.host, link.searchParams.get("template"), link.searchParams.get("what")]).toEqual(["github.com", "share.yml", `a (a ${pack("a").manifest.version})`]);
    expect(nextVersion("1.4.2")).toBe("1.5.0");
  });
  it("the places that still name a hero who stays home are found", () => {
    const toren = hero("toren", "Toren Ash", { nickname: "Crow" });
    const campaign = {
      name: "Tuesday",
      party: [mira],
      lore: {
        entries: [
          { name: "Harbour", dmNote: "Owes Mira 20 gp" },
          { name: "Mirador", dmNote: "A tower." },
        ],
      },
      scenes: [{ title: "The pier", text: "@[Crow] sees her first." }],
      secrets: [{ title: "Who rang it", clues: [{ text: "Toren's glove" }] }],
    };
    expect(namesLeft(campaign, [mira, toren])).toEqual([
      { hero: "Mira Vale", places: ["Harbour"] },
      { hero: "Toren Ash", places: ["The pier", "Who rang it"] },
    ]);
    expect(stayingHome(base([mira, toren]), ["mira"]).map((p) => p.id)).toEqual(["toren"]);
  });
});
