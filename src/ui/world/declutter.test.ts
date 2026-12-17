import { describe, expect, it } from "vitest";
import { declutter } from "./declutter";

describe("a busy map stays readable", () => {
  it("hides a pin on top of a more important one, and shows it once there's room", () => {
    const near = declutter([
      { id: "region", x: 100, y: 100, chars: 6 },
      { id: "town", x: 105, y: 102, chars: 4 },
    ]);
    expect([...near.shown]).toEqual(["region"]);
    const apart = declutter([
      { id: "region", x: 100, y: 100, chars: 6 },
      { id: "town", x: 300, y: 300, chars: 4 },
    ]);
    expect([...apart.shown]).toEqual(["region", "town"]);
  });
  it("keeps the picked pin and party members whatever is around", () => {
    const r = declutter([
      { id: "region", x: 100, y: 100, chars: 6 },
      { id: "picked", x: 102, y: 100, chars: 6, keep: true },
    ]);
    expect(r.shown.has("picked")).toBe(true);
    expect(r.named.has("picked")).toBe(true);
  });
  it("names a pin only when its name has room", () => {
    const r = declutter([
      { id: "a", x: 100, y: 100, chars: 20 },
      { id: "b", x: 125, y: 100, chars: 20 },
    ]);
    expect([...r.shown]).toEqual(["a", "b"]);
    expect([...r.named]).toEqual(["a"]);
  });
});
