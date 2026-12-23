import { describe, expect, it } from "vitest";
import { easterSunday, FESTIVALS, festivalOn, nextFestival } from "./festivals";

const on = (iso: string) => festivalOn(new Date(`${iso}T12:00:00`));

describe("festivals", () => {
  it("knows Easter", () => {
    expect(easterSunday(2024)).toEqual([3, 31]);
    expect(easterSunday(2025)).toEqual([4, 20]);
    expect(easterSunday(2026)).toEqual([4, 5]);
    expect(easterSunday(2027)).toEqual([3, 28]);
    expect(easterSunday(2038)).toEqual([4, 25]);
  });
  it("starts and ends each festival on its day", () => {
    const table: [string, ReturnType<typeof on>][] = [
      ["2026-12-07", undefined],
      ["2026-12-08", "christmas"],
      ["2026-12-29", "christmas"],
      ["2026-12-30", "newyear"],
      ["2027-01-02", "newyear"],
      ["2027-01-03", "christmas"],
      ["2027-01-06", "christmas"],
      ["2027-01-07", undefined],
      // Shrove Tuesday 2027 is 9 February.
      ["2027-02-04", undefined],
      ["2027-02-05", "carnival"],
      ["2027-02-09", "carnival"],
      ["2027-03-20", undefined],
      ["2027-03-21", "easter"],
      ["2027-03-29", "easter"],
      ["2027-03-30", undefined],
      ["2026-06-19", undefined],
      ["2026-06-24", "midsummer"],
      ["2026-06-30", undefined],
      ["2026-10-23", undefined],
      ["2026-10-31", "halloween"],
      ["2026-11-01", "halloween"],
      ["2026-11-02", undefined],
    ];
    for (const [day, festival] of table) expect(on(day), day).toBe(festival);
  });
  it("finds the lunar new year, letting carnival have its days", () => {
    // 29 January 2025; 17 February 2026, which is also Shrove Tuesday.
    expect(on("2025-01-28")).toBeUndefined();
    expect(on("2025-01-29")).toBe("lunar");
    expect(on("2025-02-12")).toBe("lunar");
    expect(on("2025-02-13")).toBeUndefined();
    expect(on("2026-02-17")).toBe("carnival");
    expect(on("2026-02-18")).toBe("lunar");
  });
  it("says what comes next", () => {
    const next = nextFestival(new Date("2026-12-23T12:00:00"));
    expect(next.festival).toBe("newyear");
    expect([next.from.getMonth() + 1, next.from.getDate()]).toEqual([12, 30]);
    expect(nextFestival(new Date("2026-07-15T12:00:00")).festival).toBe("halloween");
  });
  it("has every festival every year", () => {
    for (let y = 2024; y < 2045; y++) {
      const seen = new Set(Array.from({ length: 366 }, (_, i) => festivalOn(new Date(y, 0, 1 + i, 12))));
      for (const f of FESTIVALS) expect(seen.has(f), `${f} ${y}`).toBe(true);
    }
  });
});
