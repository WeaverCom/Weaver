/**
 * Which festival a date falls in, worked out on the device: fixed dates, dates counted from Easter, and the
 * lunar new year from the browser's own Chinese calendar. Nothing is looked up online.
 */
export type Festival = "christmas" | "newyear" | "carnival" | "lunar" | "easter" | "midsummer" | "halloween";
export const FESTIVALS: Festival[] = ["newyear", "carnival", "lunar", "easter", "midsummer", "halloween", "christmas"];

const DAY = 86_400_000;
/** The day as a number, free of time zones and daylight saving. */
const dayOf = (year: number, month: number, day: number) => Math.round(Date.UTC(year, month - 1, day) / DAY);

/** Easter Sunday in the Gregorian calendar (the anonymous algorithm), as [month, day]. */
export function easterSunday(year: number): [number, number] {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return [Math.floor(n / 31), (n % 31) + 1];
}

let chinese: Intl.DateTimeFormat | null | undefined;
/** The first fifteen days of the Chinese year, up to the lantern festival. Never, where the browser lacks the calendar. */
function lunarNewYear(date: Date): boolean {
  if (chinese === undefined) {
    try {
      const f = new Intl.DateTimeFormat("en-u-ca-chinese", { month: "numeric", day: "numeric" });
      chinese = f.resolvedOptions().calendar === "chinese" ? f : null;
    } catch {
      chinese = null;
    }
  }
  if (!chinese) return false;
  const parts = chinese.formatToParts(date);
  const value = (type: string) => parts.find((p) => p.type === type)?.value;
  // A leap first month reads "1bis", so it doesn't count.
  return value("month") === "1" && Number(value("day")) <= 15;
}

/** The festival on a date (the device's own day), if any. */
export function festivalOn(date: Date): Festival | undefined {
  const [y, m, d] = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  const at = m * 100 + d;
  if (at >= 1230 || at <= 102) return "newyear";
  // From early December until the Epiphany.
  if (at >= 1208 || at <= 106) return "christmas";
  if (at >= 1024 || (m === 11 && d === 1)) return at <= 1101 ? "halloween" : undefined;
  if (at >= 620 && at <= 629) return "midsummer";
  const fromEaster = dayOf(y, m, d) - dayOf(y, ...easterSunday(y));
  // From the Friday before to Shrove Tuesday; from Palm Sunday to Easter Monday.
  if (fromEaster >= -51 && fromEaster <= -47) return "carnival";
  if (fromEaster >= -7 && fromEaster <= 1) return "easter";
  return lunarNewYear(date) ? "lunar" : undefined;
}

/** The next festival to begin after a date, and its first day. */
export function nextFestival(date: Date): { festival: Festival; from: Date } {
  let before = festivalOn(date);
  for (let i = 1; i <= 366; i++) {
    // Noon, so a clock change can't move it to another day.
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate() + i, 12);
    const festival = festivalOn(day);
    if (festival && festival !== before) return { festival, from: day };
    before = festival;
  }
  throw new Error("A year without festivals.");
}
