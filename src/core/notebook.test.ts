import { describe, expect, it } from "vitest";
import { type Character, newCharacter } from "./character";
import { addEntry, addPage, copyForCampaign, fitCampaign, isLocked, movePage, notebookPages, removePage, setPage, toggleCheck } from "./notebook";

describe("notebook", () => {
  it("starts with 5e pages, keeping the old campaign notes", () => {
    const c = newCharacter("A");
    expect(notebookPages(c).map((p) => p.kind)).toEqual(["story", "now", "text", "text", "text", "text", "log"]);
    const noted = { ...c, story: { ...c.story, campaignNotes: "Met the duke." } };
    expect(notebookPages(noted)[2]).toMatchObject({ kind: "text", text: "Met the duke." });
    // The same pages each time they're looked at, before anything is saved.
    expect(notebookPages(c).map((p) => p.id)).toEqual(notebookPages(c).map((p) => p.id));
  });

  it("adds, moves, removes pages and dated entries", () => {
    let c = newCharacter("A");
    const r = addPage(c, "text", "Spells to find");
    c = r.character;
    expect(notebookPages(c).at(-1)?.title).toBe("Spells to find");
    c = movePage(c, r.id, -1);
    expect(notebookPages(c).at(-2)?.id).toBe(r.id);
    const log = notebookPages(c).find((p) => p.kind === "log")!;
    c = addEntry(c, log.id, "2026-12-17");
    expect(notebookPages(c).find((p) => p.id === log.id)?.entries[0]).toMatchObject({ date: "2026-12-17", text: "" });
    c = removePage(c, r.id);
    expect(notebookPages(c).some((p) => p.id === r.id)).toBe(false);
  });

  it("ticks the right checklist item", () => {
    const text = "- [ ] Find the wand\n- [x] Pay the debt\nnotes\n- [ ] Rest";
    expect(toggleCheck(text, 0)).toBe("- [x] Find the wand\n- [x] Pay the debt\nnotes\n- [ ] Rest");
    expect(toggleCheck(text, 1)).toBe("- [ ] Find the wand\n- [ ] Pay the debt\nnotes\n- [ ] Rest");
    expect(toggleCheck(text, 2)).toBe("- [ ] Find the wand\n- [x] Pay the debt\nnotes\n- [x] Rest");
  });
});

import { autoList, moveInto, sectionPath } from "./notebook";
import { newEntry, starterTypes } from "./lore";

describe("notebook sections", () => {
  it("nests pages in sections, never a section inside itself, and lifts pages out of a removed section", () => {
    let c = newCharacter("A");
    const sec = addPage(c, "section", "Bellhaven");
    c = sec.character;
    const inner = addPage(c, "section", "Docks", sec.id);
    c = inner.character;
    const page = addPage(c, "text", "Contacts", inner.id);
    c = page.character;
    expect(sectionPath(notebookPages(c), page.id).map((p) => p.title)).toEqual(["Bellhaven", "Docks"]);
    expect(moveInto(c, sec.id, inner.id)).toBe(c);
    c = removePage(c, inner.id);
    expect(notebookPages(c).find((p) => p.id === page.id)?.parentId).toBe(sec.id);
  });
});

describe("notebook pages that fill themselves", () => {
  const [person, place] = starterTypes([
    { name: "People", icon: "user", fields: [] },
    { name: "Places", icon: "castle", fields: [] },
  ]);
  const harbour = { ...newEntry(person, "Harbourmaster"), id: "h" };
  const saltmere = { ...newEntry(place, "Saltmere"), id: "l" };
  const campaign = {
    handouts: [
      { id: "q", kind: "quest" as const, title: "Find the wand", body: "", to: [], status: "open" as const, hidden: false, updatedAt: "" },
      { id: "n", kind: "npc" as const, title: "Captain Vex", body: "", to: [], status: "open" as const, hidden: false, updatedAt: "" },
      { id: "x", kind: "quest" as const, title: "Secret", body: "", to: ["someone-else"], status: "open" as const, hidden: false, updatedAt: "" },
    ],
    party: [
      { id: "me", name: "Aria" },
      { id: "b", name: "Bram" },
    ],
    lore: { types: [person, place], entries: [harbour, saltmere] },
  };
  it("keeps up with the campaign and with what the notes mention", () => {
    let c = { ...newCharacter("Aria"), id: "me" };
    expect(autoList(c, campaign, "quests").map((q) => q.name)).toEqual(["Find the wand"]);
    expect(autoList(c, campaign, "people").map((q) => q.name)).toEqual(["Captain Vex", "Bram"]);
    const quests = notebookPages(c)[1];
    c = setPage(c, { ...quests, text: "Owes @[Harbourmaster] money, met him in @[Saltmere]." });
    expect(autoList(c, campaign, "people").map((q) => q.name)).toEqual(["Captain Vex", "Bram", "Harbourmaster"]);
    expect(autoList(c, campaign, "places").map((q) => q.name)).toEqual(["Saltmere"]);
    expect(autoList(c, undefined, "people")).toEqual([]);
  });
});

import { placePage } from "./notebook";

describe("dragging notebook pages", () => {
  it("drops a page before, after or inside, and never a section inside itself", () => {
    let c = newCharacter("A");
    const ids = notebookPages(c).map((p) => p.id);
    c = placePage(c, ids[0], ids[2], "after");
    expect(
      notebookPages(c)
        .map((p) => p.id)
        .slice(0, 3),
    ).toEqual([ids[1], ids[2], ids[0]]);
    c = placePage(c, ids[0], ids[1], "before");
    expect(notebookPages(c)[0].id).toBe(ids[0]);
    const sec = addPage(c, "section", "S");
    c = placePage(sec.character, ids[3], sec.id, "inside");
    expect(notebookPages(c).find((p) => p.id === ids[3])?.parentId).toBe(sec.id);
    c = placePage(c, ids[4], ids[3], "after");
    expect(notebookPages(c).find((p) => p.id === ids[4])?.parentId).toBe(sec.id);
    expect(placePage(c, sec.id, ids[3], "before")).toBe(c);
    expect(placePage(c, ids[1], ids[2], "inside")).toBe(c);
  });

  it("keeps the Story page: added to old notebooks, never removed, moved where the player likes", () => {
    let c = newCharacter("A");
    c = { ...c, notebook: { pages: [{ id: "x", title: "Mine", kind: "text", text: "", entries: [] }] } };
    expect(notebookPages(c).map((p) => p.kind)).toEqual(["story", "text"]);
    c = movePage(c, "story", 1);
    expect(notebookPages(c).map((p) => p.id)).toEqual(["x", "story"]);
    expect(removePage(c, "story")).toBe(c);
  });

  it("adds the campaign's pages on joining, locked while in it", () => {
    let c: Character = { ...newCharacter("A"), campaignId: "c1" };
    c = fitCampaign(c, "Curse of the Fen");
    const pages = notebookPages(c);
    const section = pages.find((p) => p.kind === "section" && p.campaignId === "c1")!;
    expect(section.title).toBe("Curse of the Fen");
    const kids = pages.filter((p) => p.parentId === section.id);
    expect(kids.map((p) => p.auto ?? p.kind)).toEqual(["quests", "people", "places", "party", "log", "text"]);
    // The starter pages that already filled in from a campaign moved in, not twinned.
    expect(pages.filter((p) => p.auto === "quests")).toHaveLength(1);
    for (const p of [section, ...kids]) {
      expect(isLocked(c, p)).toBe(true);
      expect(removePage(c, p.id)).toBe(c);
    }
    // Saving again changes nothing.
    expect(fitCampaign(c, "Curse of the Fen")).toBe(c);
  });

  it("keeps the player's own pages in Previous campaigns on switching, not the GM's", () => {
    let c: Character = fitCampaign({ ...newCharacter("A"), campaignId: "c1" }, "Fen");
    const section = notebookPages(c).find((p) => p.kind === "section" && p.campaignId === "c1")!;
    const kids = notebookPages(c).filter((p) => p.parentId === section.id);
    const log = kids.find((p) => p.kind === "log")!;
    c = addEntry(c, log.id, "2026-12-01");
    const people = kids.find((p) => p.auto === "people")!;
    c = setPage(c, { ...people, text: "Ana owes me." });
    c = fitCampaign({ ...c, campaignId: "c2" }, "Sky");
    const pages = notebookPages(c);
    const prev = pages.find((p) => p.holds === "previous")!;
    const old = pages.find((p) => p.id === section.id)!;
    expect(old).toMatchObject({ parentId: prev.id, title: "Fen" });
    expect(old.campaignId).toBeUndefined();
    const left = pages.filter((p) => p.parentId === old.id);
    // Quests and places only the GM filled are gone; People keeps what the player wrote, no longer filling in.
    expect(left.map((p) => p.title)).toEqual(["People", "Session log", "Campaign notes"]);
    expect(left.every((p) => !p.auto && !isLocked(c, p))).toBe(true);
    expect(left.find((p) => p.kind === "log")?.entries).toHaveLength(1);
    // The new campaign got its own pages.
    expect(pages.some((p) => p.kind === "section" && p.campaignId === "c2")).toBe(true);
    // Leaving the campaign altogether archives it too.
    c = fitCampaign({ ...c, campaignId: undefined });
    expect(notebookPages(c).filter((p) => p.parentId === prev.id)).toHaveLength(2);
  });

  it("copies a character for another campaign without the old campaign's pages or play", () => {
    let c: Character = fitCampaign({ ...newCharacter("A"), campaignId: "c1", story: { ...newCharacter("A").story, backstory: "Born in the fen.", campaignNotes: "GM secret" } }, "Fen");
    c = { ...c, claimedGifts: ["g1"], campaignRoles: { r: "v" }, play: { ...c.play, hpTemp: 5 } };
    c = { ...c, party: { ...c.party, outbox: [{ id: "o", to: "x", at: "2026-01-01", kind: "gold", text: "", gp: 5 }] } };
    const copy = copyForCampaign(c, "c2");
    expect(copy.id).not.toBe(c.id);
    expect(copy).toMatchObject({ campaignId: "c2", claimedGifts: [], campaignRoles: {}, story: { backstory: "Born in the fen.", campaignNotes: "" } });
    expect(copy.play.hpTemp).toBe(0);
    expect(copy.party.outbox).toEqual([]);
    expect(copy.notebook).toBeUndefined();
    expect(notebookPages(fitCampaign(copy, "Sky")).some((p) => p.title === "Fen")).toBe(false);
  });
});
