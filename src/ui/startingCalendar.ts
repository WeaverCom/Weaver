/** The two calendars a world can start with, with month and day names in the reader's language. */
import { type CALENDAR_STARTS, newWorldCalendar, type WorldCalendar } from "../core/worldCalendar";
import { getLocale, t } from "@/i18n";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const capital = (s: string) => s.charAt(0).toLocaleUpperCase(getLocale()) + s.slice(1);

export function startingCalendar(kind: keyof typeof CALENDAR_STARTS): WorldCalendar {
  const month = (n: number) => (kind === "even" ? t("Month {n}", { n: ROMAN[n - 1] }) : capital(new Date(2023, n - 1, 1).toLocaleDateString(getLocale(), { month: "long" })));
  // 2 January 2023 was a Monday.
  const day = (n: number) => (kind === "even" ? t("Day {n}", { n: ROMAN[n - 1] }) : capital(new Date(2023, 0, 1 + n).toLocaleDateString(getLocale(), { weekday: "long" })));
  return newWorldCalendar(kind, month, day, t("Moon"));
}
