import { describe, expect, it } from "vitest";
import { EMPTY_HISTORY, LIMIT, MERGE_MS, type MapSnapshot, record, redo, undo } from "./mapHistory";

const snap = (n: number): MapSnapshot => ({ pins: [{ id: "p", x: n, y: n, label: "", reveal: { mode: "inherit" } }], map: undefined });

describe("map undo history", () => {
  it("undoes and redoes a change", () => {
    let world: Record<string, MapSnapshot> = { a: snap(1) };
    const h1 = record(EMPTY_HISTORY, "a", world.a, 0);
    world = { a: snap(2) };
    const u = undo(h1, (id) => world[id]);
    expect(u.apply).toEqual({ entryId: "a", snapshot: snap(1) });
    world = { a: u.apply!.snapshot };
    const r = redo(u.history, (id) => world[id]);
    expect(r.apply).toEqual({ entryId: "a", snapshot: snap(2) });
    expect(r.history.redo).toHaveLength(0);
    expect(r.history.undo).toHaveLength(1);
  });

  it("makes quick changes to the same map one step, and keeps slower ones apart", () => {
    let h = record(EMPTY_HISTORY, "a", snap(1), 0);
    h = record(h, "a", snap(2), MERGE_MS - 1);
    h = record(h, "a", snap(3), 2 * MERGE_MS - 2);
    expect(h.undo).toHaveLength(1);
    expect(h.undo[0].before).toEqual(snap(1));
    h = record(h, "a", snap(4), 10 * MERGE_MS);
    h = record(h, "b", snap(5), 10 * MERGE_MS + 1);
    expect(h.undo).toHaveLength(3);
  });

  it("a new change clears redo", () => {
    const h = record(EMPTY_HISTORY, "a", snap(1), 0);
    const u = undo(h, () => snap(2));
    expect(u.history.redo).toHaveLength(1);
    expect(record(u.history, "a", snap(1), 5000).redo).toHaveLength(0);
  });

  it("skips steps for maps that are gone, and does nothing when empty", () => {
    let h = record(EMPTY_HISTORY, "a", snap(1), 0);
    h = record(h, "gone", snap(2), 5000);
    const u = undo(h, (id) => (id === "a" ? snap(3) : undefined));
    expect(u.apply?.entryId).toBe("a");
    expect(u.history.undo).toHaveLength(0);
    expect(undo(EMPTY_HISTORY, () => snap(1)).apply).toBeUndefined();
  });

  it("keeps at most LIMIT steps", () => {
    let h = EMPTY_HISTORY;
    for (let i = 0; i < LIMIT + 10; i++) h = record(h, "a", snap(i), i * 10 * MERGE_MS);
    expect(h.undo).toHaveLength(LIMIT);
    expect(h.undo[0].before).toEqual(snap(10));
  });
});
