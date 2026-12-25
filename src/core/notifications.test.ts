import { describe, expect, it } from "vitest";
import { newCampaign, type Campaign, type Handout } from "./campaign";
import { newCharacter, type Character } from "./character";
import { campaignNews, EMPTY_BOX, giftNews, receive, reminders, TOPICS, NEWS_KINDS, topicOf } from "./notifications";
import { NO_ANSWER, type Booking, type Poll } from "./schedule";

const NOW = Date.parse("2027-01-05T12:00:00Z");
const at = (h: number) => new Date(NOW + h * 3_600_000).toISOString();
const poll = (id: string, more: Partial<Poll> = {}): Poll => ({ id, title: "", minutes: 180, windows: [{ start: at(24), end: at(30) }], gm: NO_ANSWER, closed: false, createdAt: at(0), ...more });
const booking = (id: string, start: string): Booking => ({ id, title: "Vault", start, minutes: 180, note: "" });
const base = (role: Campaign["role"], more: Partial<Campaign> = {}): Campaign => ({ ...newCampaign("Tuesday", "5e-2024"), id: "c", role, ...more });
const hero = (id: string, more: Partial<Character> = {}): Character => ({ ...newCharacter(id), id, campaignId: "c", ...more });
const kinds = (old: Campaign, next: Campaign, mine: Character[] = []) => campaignNews(old, next, mine, NOW).map((n) => n.kind);

describe("what a player hears", () => {
  it("a question about dates, unless it was there or is answered", () => {
    const old = base("player");
    const next = base("player", { schedule: { polls: [poll("p"), poll("q", { closed: true })], bookings: [] } });
    expect(kinds(old, next)).toEqual(["ask"]);
    expect(kinds(next, next)).toEqual([]);
    const me = hero("me", { replies: [{ pollId: "p", ...NO_ANSWER, votes: { a: "up" }, at: at(0) }] });
    expect(kinds(old, next, [me])).toEqual([]);
  });
  it("sessions booked, moved and cancelled, but not past ones", () => {
    const on = (...bookings: Booking[]) => base("player", { schedule: { polls: [], bookings } });
    expect(kinds(on(), on(booking("a", at(48)), booking("old", at(-48))))).toEqual(["booked"]);
    expect(kinds(on(booking("a", at(48))), on(booking("a", at(72))))).toEqual(["moved"]);
    expect(kinds(on(booking("a", at(48)), booking("old", at(-48))), on())).toEqual(["cancelled"]);
  });
  it("handouts they may read, gifts and offers for their characters", () => {
    const handout = (id: string, to: string[], hidden = false): Handout => ({ id, kind: "handout", title: id, body: "", to, status: "open", hidden, updatedAt: at(0) });
    const gift = (id: string, characterId: string) => ({ id, name: "Rope", quantity: 2, notes: "", characterId, gp: 0, at: at(0) });
    const next = base("player", {
      handouts: [handout("all", []), handout("me", ["me"]), handout("other", ["x"]), handout("draft", [], true)],
      gifts: [gift("g1", "me"), gift("g2", "x")],
      board: { ...base("player").board, members: [{ id: "x", name: "Toren", nickname: "" }], offers: [{ id: "o", from: "x", to: "me", at: at(0), kind: "note", text: "secret" }] },
    });
    const news = campaignNews(base("player"), next, [hero("me")], NOW);
    expect(news.map((n) => [n.kind, n.what ?? n.who])).toEqual([
      ["handout", "all"],
      ["handout", "me"],
      ["gift", "Rope × 2"],
      ["offer", "Toren"],
    ]);
    expect(giftNews(next, hero("me", { claimedGifts: ["g1"] }))).toEqual([]);
  });
  it("what the GM asks of their character, once, unless it's answered", () => {
    const next = base("player", { asks: [{ id: "a", at: at(0), to: ["me", "x"], kind: "roll", what: "save:dex" }] });
    expect(campaignNews(base("player"), next, [hero("me")], NOW).map((n) => [n.kind, n.characterId])).toEqual([["call", "me"]]);
    expect(kinds(next, next, [hero("me")])).toEqual([]);
    expect(kinds(base("player"), next, [hero("me", { asked: [{ id: "a", result: 12 }] })])).toEqual([]);
  });
});

describe("what the GM hears", () => {
  it("who joined, answered or asks for a level; not about their own characters", () => {
    const schedule = { polls: [poll("p")], bookings: [] };
    const reply = { pollId: "p", ...NO_ANSWER, votes: { a: "down" as const }, at: at(0) };
    const old = base("dm", { schedule, party: [hero("a"), hero("mine")] });
    const next = base("dm", { schedule, party: [hero("a", { replies: [reply], levelRequest: 2 }), hero("b"), hero("mine", { replies: [reply] })] });
    expect(kinds(old, next, [hero("mine")])).toEqual(["level", "answered", "joined"]);
    expect(kinds(next, next)).toEqual([]);
  });
});

describe("reminders and the box", () => {
  it("reminds a day and an hour before", () => {
    const c = (h: number) => [base("player", { schedule: { polls: [], bookings: [booking("a", at(h))] } })];
    expect(reminders(c(30), NOW)).toEqual([]);
    const [day] = reminders(c(20), NOW);
    const [hour] = reminders(c(0.5), NOW);
    expect([day.kind, day.id.endsWith(":day"), hour.id.endsWith(":hour")]).toEqual(["soon", true, true]);
    expect(reminders(c(-1), NOW)).toEqual([]);
  });
  it("tells a thing once, also after it's cleared", () => {
    const news = reminders([base("player", { schedule: { polls: [], bookings: [booking("a", at(5))] } })], NOW);
    const first = receive(EMPTY_BOX, news);
    expect(first.fresh).toHaveLength(1);
    expect(receive({ ...first.box, items: [] }, news).fresh).toEqual([]);
  });
  it("a moved session takes the place of its old date", () => {
    const on = (h: number) => base("player", { schedule: { polls: [], bookings: [booking("a", at(h))] } });
    const a = receive(EMPTY_BOX, campaignNews(base("player"), on(48), [], NOW)).box;
    const b = receive(a, campaignNews(on(48), on(72), [], NOW)).box;
    expect(b.items.map((x) => x.kind)).toEqual(["moved"]);
  });
  it("every kind belongs to a topic", () => {
    expect(Object.values(TOPICS).flat().sort()).toEqual([...NEWS_KINDS].sort());
    expect(topicOf("gift")).toBe("story");
  });
});
