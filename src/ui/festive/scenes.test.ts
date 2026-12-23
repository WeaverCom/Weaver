import { describe, expect, it } from "vitest";
import { FESTIVALS } from "../../core/festivals";
import { gust, move, seeded, sky, type Box } from "./scenes";

const box: Box = { w: 1000, h: 700, s: 1 };

describe("festive scenes", () => {
  it("fills every festival's sky the same way each time, and less of it on a small cloth", () => {
    for (const f of FESTIVALS) {
      expect(sky(f, box).length, f).toBeGreaterThan(4);
      expect(sky(f, box)).toEqual(sky(f, box));
      expect(sky(f, { w: 300, h: 60, s: 0.42 }).length, f).toBeLessThan(8);
    }
  });
  it("keeps what's in the sky within it, however long it runs", () => {
    for (const f of FESTIVALS) {
      const things = sky(f, box);
      for (let i = 0; i < 3000; i++) for (const t of things) move(t, box, i * 0.05, 0.05);
      for (const t of things) {
        expect(t.x, f).toBeGreaterThanOrEqual(-40);
        expect(t.x, f).toBeLessThanOrEqual(1040);
        expect(t.y, f).toBeGreaterThanOrEqual(-40);
        expect(t.y, f).toBeLessThanOrEqual(740);
      }
    }
  });
  it("lets a gust blow over and be gone", () => {
    for (const f of FESTIVALS) {
      const things = gust(f, box, seeded(1));
      for (let i = 0; i < 1200; i++) for (const t of things) move(t, box, i * 0.05, 0.05, true);
      for (const t of things) expect(t.kind === "rocket" ? t.age > 2.2 : t.x < -60 || t.x > 1060 || t.y < -80 || t.y > 740, `${f} ${t.kind}`).toBe(true);
    }
  });
});
