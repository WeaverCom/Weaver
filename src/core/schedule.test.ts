import { describe, expect, it } from "vitest";
import { Campaign, joinCampaign, mergeParty, newCampaign, sharedCampaign, touch } from "./campaign";
import { newCharacter } from "./character";
import { bestTimes, during, mark, monthPage, nextBooking, NO_ANSWER, sideBySide, startAt, verdicts, windowsFor, withReply, type Answer, type Person, type Poll, type Slot } from "./schedule";

const at = (h: number, day = 5) => new Date(Date.UTC(2027, 0, day, h)).toISOString();
const slot = (a: number, b: number, free: boolean, day = 5): Slot => ({ start: at(a, day), end: at(b, day), free });
const person = (id: string, a: Partial<Answer>): Person => ({ id, name: id, answer: { ...NO_ANSWER, ...a }, answered: true });
const poll = (p: Partial<Poll> = {}): Poll => ({
  id: "p",
  title: "",
  minutes: 180,
  windows: [
    { start: at(18), end: at(24) },
    { start: at(18, 6), end: at(24, 6) },
  ],
  gm: NO_ANSWER,
  closed: false,
  createdAt: at(0),
  ...p,
});

describe("suggesting on the hours", () => {
  it("starts at the hour picked, or as late as still fits", () => {
    expect(startAt(poll(), at(19), 0)).toBe(at(19));
    expect(startAt(poll(), at(23), 0)).toBe(at(21));
    expect(startAt(poll({ minutes: 600 }), at(19), 0)).toBeUndefined();
    expect(startAt(poll(), at(12), 0)).toBeUndefined();
    expect(startAt(poll(), at(19), Date.parse(at(20)))).toBeUndefined();
  });

  it("puts only what overlaps side by side", () => {
    const x = (id: string, a: number, b: number) => ({ id, start: at(a), end: at(b) });
    const placed = sideBySide([x("c", 22, 24), x("a", 18, 20), x("b", 19, 22)]);
    expect(placed.map((p) => [p.id, p.lane, p.lanes])).toEqual([
      ["a", 0, 2],
      ["b", 1, 2],
      ["c", 0, 1],
    ]);
  });
});

describe("marking time", () => {
  it("joins neighbours, cuts into what was there, and clears", () => {
    let s = mark([], at(18), at(19), true);
    s = mark(s, at(19), at(22), true);
    expect(s).toEqual([slot(18, 22, true)]);
    s = mark(s, at(20), at(21), false);
    expect(s).toEqual([slot(18, 20, true), slot(20, 21, false), slot(21, 22, true)]);
    expect(mark(s, at(18), at(22), undefined)).toEqual([]);
  });
  it("is busy when any of it is, free only when all of it is", () => {
    const s = [slot(18, 20, true), slot(20, 21, true), slot(22, 23, false)];
    expect(during(s, at(18), at(21))).toBe("free");
    expect(during(s, at(18), at(22))).toBeUndefined();
    expect(during(s, at(21), at(24))).toBe("busy");
    // Ending as the busy time begins is fine.
    expect(during(s, at(19), at(21))).toBe("free");
  });
});

describe("suggested dates", () => {
  const gm = person("gm", { slots: [slot(18, 24, true)], suggestions: [{ id: "a", start: at(19) }] });
  it("are valid until someone votes against them or is busy, and are kept either way", () => {
    const [ok] = verdicts(poll(), [gm, person("mira", { votes: { a: "up" } })]);
    expect(ok).toMatchObject({ valid: true });
    expect(ok.up.map((p) => p.id)).toEqual(["gm", "mira"]);

    const [voted] = verdicts(poll(), [gm, person("mira", { votes: { a: "down" } })]);
    expect(voted).toMatchObject({ valid: false, busy: [] });
    expect(voted.down.map((p) => p.id)).toEqual(["mira"]);

    // Busy for the last hour of three is enough, even with a thumbs up.
    const [busy] = verdicts(poll(), [gm, person("mira", { votes: { a: "up" }, slots: [slot(21, 23, false)] })]);
    expect(busy.valid).toBe(false);
    expect(busy.busy.map((p) => p.id)).toEqual(["mira"]);
    expect(busy.up.map((p) => p.id)).toEqual(["gm"]);
    // A shorter session ends before.
    expect(verdicts(poll({ minutes: 120 }), [gm, person("mira", { slots: [slot(21, 23, false)] })])[0].valid).toBe(true);
  });
  it("turn a thumbs up into a thumbs down while its owner is busy, and back after", () => {
    const votes = { a: "up" } as const;
    const counted = (mira: Partial<Answer>) => {
      const [v] = verdicts(poll(), [gm, person("mira", mira)]);
      return { up: v.up.map((p) => p.id), down: v.down.map((p) => p.id), turned: v.turned.map((p) => p.id) };
    };
    const busy = mark([], at(21), at(22), false);
    expect(counted({ votes, slots: busy })).toEqual({ up: ["gm"], down: ["mira"], turned: ["mira"] });
    expect(counted({ votes, slots: mark(busy, at(21), at(22), undefined) })).toEqual({ up: ["gm", "mira"], down: [], turned: [] });
    expect(counted({ votes, slots: mark(busy, at(21), at(22), true) })).toEqual({ up: ["gm", "mira"], down: [], turned: [] });
    // Only a thumbs up turns: being busy is no vote by itself, and a thumbs down stays one.
    expect(counted({ slots: busy })).toEqual({ up: ["gm"], down: [], turned: [] });
    expect(counted({ votes: { a: "down" }, slots: busy })).toEqual({ up: ["gm"], down: ["mira"], turned: [] });
    expect(counted({ votes: { a: "down" } })).toEqual({ up: ["gm"], down: ["mira"], turned: [] });
    // Whoever suggested it is for it, until they're busy.
    const [own] = verdicts(poll(), [person("gm", { ...gm.answer, slots: [slot(19, 20, false)] })]);
    expect(own).toMatchObject({ up: [], valid: false });
    expect(own.turned.map((p) => p.id)).toEqual(["gm"]);
  });
  it("the GM's own answer counts, and a date outside the times asked for can't be", () => {
    const mira = person("mira", {
      suggestions: [
        { id: "b", start: at(19, 6) },
        { id: "c", start: at(22, 6) },
      ],
    });
    const all = verdicts(poll(), [person("gm", { slots: [slot(18, 20, false, 6)] }), mira]);
    expect(all.find((v) => v.suggestion.id === "b")?.busy.map((p) => p.id)).toEqual(["gm"]);
    expect(all.find((v) => v.suggestion.id === "c")).toMatchObject({ outside: true, valid: false });
  });
  it("puts valid ones first, best liked on top, and counts a copied id once", () => {
    const all = verdicts(poll(), [
      gm,
      person("mira", { votes: { a: "down", b: "up" }, suggestions: [{ id: "c", start: at(20, 6) }] }),
      person("toren", {
        suggestions: [
          { id: "b", start: at(18, 6) },
          { id: "a", start: at(18) },
        ],
      }),
    ]);
    expect(all.map((v) => [v.suggestion.id, v.valid])).toEqual([
      ["b", true],
      ["c", true],
      ["a", false],
    ]);
  });
});

describe("best times", () => {
  it("offers one per day, never where someone is busy, was suggested or is past, and none on a day with a date that works", () => {
    const people = [
      person("gm", { slots: [slot(18, 24, true), slot(18, 24, true, 6)] }),
      person("mira", { slots: [slot(18, 20, false), slot(20, 24, true), slot(19, 23, true, 6)], suggestions: [{ id: "x", start: at(19, 6) }] }),
    ];
    expect(bestTimes(poll(), people, 3, 0)).toEqual([{ start: at(20), free: 2 }]);
    // Once voted against, that day is open to better ideas.
    people[0].answer.votes = { x: "down" };
    expect(bestTimes(poll(), people, 3, 0)).toEqual([
      { start: at(20), free: 2 },
      { start: at(20, 6), free: 2 },
    ]);
    expect(bestTimes(poll(), people, 3, Date.parse(at(1, 7)))).toEqual([]);
  });
});

describe("the calendar", () => {
  it("makes a stretch for each chosen day, past midnight too", () => {
    const w = windowsFor("2027-01-04", "2027-01-10", [5, 6], 20, 26);
    expect(w.map((x) => new Date(x.start).getDay())).toEqual([5, 6]);
    for (const x of w) expect(Date.parse(x.end) - Date.parse(x.start)).toBe(6 * 3_600_000);
    expect(windowsFor("2027-01-04", "2027-01-10", [5], 20, 20)).toEqual([]);
    expect(windowsFor("", "2027-01-10", [5], 18, 20)).toEqual([]);
    expect(windowsFor("2027-01-01", "2029-01-01", [0, 1, 2, 3, 4, 5, 6], 1, 2)).toHaveLength(62);
  });
  it("lays a month out in whole weeks", () => {
    const page = monthPage(2027, 1, 1);
    // February 2027 begins on a Monday and fills four weeks exactly.
    expect(page).toHaveLength(4);
    expect(page.flat().map((d) => d.getDate())).toEqual(Array.from({ length: 28 }, (_, i) => i + 1));
    expect(monthPage(2027, 1, 0)[0][0].getDate()).toBe(31);
  });
  it("knows the next session, counting one that's being played", () => {
    const b = (id: string, h: number) => ({ id, title: "", start: at(h), minutes: 120, note: "" });
    const s = { polls: [], bookings: [b("late", 22), b("now", 18), b("past", 10)] };
    expect(nextBooking(s, Date.parse(at(19)))?.id).toBe("now");
    expect(nextBooking(s, Date.parse(at(20)))?.id).toBe("late");
  });
});

describe("answers travel on the player's character", () => {
  it("reach the GM's party and, on the board, everyone else", () => {
    const p = poll();
    let dm: Campaign = { ...newCampaign("Tuesday", "5e-2024"), schedule: { polls: [p], bookings: [] } };
    const mira = { ...newCharacter("Mira"), campaignId: dm.id };
    mira.replies = withReply([{ pollId: "gone", ...NO_ANSWER, at: at(0) }], p.id, { ...NO_ANSWER, slots: [slot(18, 24, true)] }, dm.schedule.polls);
    expect(mira.replies.map((r) => r.pollId)).toEqual(["p"]);
    dm = mergeParty(dm, [mira]).campaign;
    const shared = Campaign.parse(JSON.parse(JSON.stringify(sharedCampaign(dm))));
    expect(shared.board.replies).toMatchObject([{ by: mira.id, pollId: "p", slots: [slot(18, 24, true)] }]);
    const player = joinCampaign({ ...newCampaign("Tuesday", "5e-2024"), id: dm.id, role: "player" }, touch(shared));
    expect(player.schedule.polls[0].id).toBe("p");
    expect(player.board.replies).toHaveLength(1);
  });
});
