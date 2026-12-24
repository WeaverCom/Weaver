import { describe, expect, it } from "vitest";
import { googleCalendarLink, sessionFile } from "./calendarExport";
import type { Booking } from "./schedule";

const session = (b: Partial<Booking> = {}): Booking => ({ id: "s1", title: "The vault", start: "2027-01-16T22:00:00.000Z", minutes: 240, note: "", ...b });

describe("a session for another calendar", () => {
  it("writes an iCalendar file with the times in UTC", () => {
    const file = sessionFile(session(), "Table night: The vault", Date.parse("2027-01-06T10:00:00Z"));
    expect(file).toContain("\r\nDTSTART:20270116T220000Z\r\nDTEND:20270117T020000Z\r\nSUMMARY:Table night: The vault\r\nEND:VEVENT\r\n");
    expect(file).toContain("\r\nUID:s1@weaver\r\n");
    expect(file).toContain("\r\nDTSTAMP:20270106T100000Z\r\n");
    expect(file.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
  });

  it("escapes text, so a note can't add lines of its own", () => {
    const file = sessionFile(session({ note: "Bring dice, snacks; C:\\maps\r\nEND:VEVENT" }), "x");
    expect(file).toContain("\r\nDESCRIPTION:Bring dice\\, snacks\\; C:\\\\maps\\nEND:VEVENT\r\n");
    expect(file.match(/^END:VEVENT\r$/gm)).toHaveLength(1);
  });

  it("folds long lines at 75 bytes without cutting a character", () => {
    const note = "Sessão 🎲 ".repeat(40).trim();
    const file = sessionFile(session({ note }), "x");
    for (const line of file.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(file.replaceAll("\r\n ", "")).toContain(`DESCRIPTION:${note}\r\n`);
  });

  it("fills in Google's new-event page", () => {
    const url = new URL(googleCalendarLink(session({ note: "Bring dice & snacks" }), "Table night: The vault"));
    expect(url.host).toBe("calendar.google.com");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      action: "TEMPLATE",
      text: "Table night: The vault",
      dates: "20270116T220000Z/20270117T020000Z",
      details: "Bring dice & snacks",
    });
  });
});
