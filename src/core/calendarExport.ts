/**
 * A booked session for someone's own calendar: as an iCalendar file (RFC 5545), which Apple Calendar,
 * Outlook, Thunderbird, Google Calendar and others read, or as a link that opens Google's new-event page filled in. Both are
 * copies: a session that moves has to be added again. Times are in UTC; the calendar shows them in local time.
 */
import { endOf, type Booking } from "./schedule";

/** 20270116T180000Z */
const stamp = (moment: string | number) => new Date(moment).toISOString().replace(/\.\d+/, "").replace(/[-:]/g, "");

const escaped = (s: string) =>
  s
    .replace(/\r\n?/g, "\n")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: calendar files can't hold them
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .replace(/[\\;,]/g, "\\$&")
    .replace(/\n/g, "\\n");

/** Lines hold at most 75 bytes; longer ones go on after a line break and a space. Characters stay whole. */
function folded(line: string): string {
  const bytes = new TextEncoder();
  let out = "";
  let room = 75;
  for (const ch of line) {
    const size = bytes.encode(ch).length;
    if (size > room) {
      out += "\r\n ";
      room = 74;
    }
    out += ch;
    room -= size;
  }
  return out;
}

/** The session as an .ics file. Its id stays the same, so many calendars update the event when a newer file is opened. */
export function sessionFile(b: Booking, title: string, now = Date.now()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Weaver//Campaign calendar//EN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${escaped(b.id)}@weaver`,
    // Grows with time, so a file saved later counts as the newer version.
    `SEQUENCE:${Math.floor(now / 60_000)}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(b.start)}`,
    `DTEND:${stamp(endOf(b))}`,
    `SUMMARY:${escaped(title)}`,
    ...(b.note ? [`DESCRIPTION:${escaped(b.note)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(folded).join("\r\n")}\r\n`;
}

/** Google Calendar's new-event page, filled in. Nothing is saved until the person saves it there. */
export function googleCalendarLink(b: Booking, title: string): string {
  const q = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${stamp(b.start)}/${stamp(endOf(b))}` });
  if (b.note) q.set("details", b.note);
  return `https://calendar.google.com/calendar/render?${q}`;
}
