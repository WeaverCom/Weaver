import { describe, expect, it } from "vitest";
import { EMPTY, LIMIT, MERGE_MS, changedKeys, recordChange, redoStep, undoStep } from "./undoHistory";
import { undoKeyOf } from "./undoKeys";

describe("undo history", () => {
  it("puts back only the fields a change touched", () => {
    const a = { name: "A", notes: "x", updatedAt: "1" };
    const b = { name: "B", notes: "x", updatedAt: "2" };
    const h = recordChange(EMPTY, a, b, 0, ["updatedAt"]);
    expect(h.undo[0].keys).toEqual(["name"]);
    // Meanwhile the notes changed elsewhere: undoing the name keeps them.
    const u = undoStep(h, { ...b, notes: "from sync" });
    expect(u.next).toEqual({ name: "A", notes: "from sync", updatedAt: "2" });
    const r = redoStep(u.history, u.next!);
    expect(r.next?.name).toBe("B");
    expect(r.history.undo).toHaveLength(1);
    expect(r.history.redo).toHaveLength(0);
  });

  it("merges quick changes to the same fields, and keeps others apart", () => {
    let h = recordChange(EMPTY, { name: "" }, { name: "A" }, 0);
    h = recordChange(h, { name: "A" }, { name: "Ab" }, MERGE_MS - 1);
    expect(h.undo).toHaveLength(1);
    expect(h.undo[0].before).toEqual({ name: "" });
    expect(h.undo[0].after).toEqual({ name: "Ab" });
    h = recordChange(h, { name: "Ab", x: 1 }, { name: "Ab", x: 2 }, MERGE_MS);
    h = recordChange(h, { name: "Ab" }, { name: "Abc" }, 10 * MERGE_MS);
    expect(h.undo).toHaveLength(3);
  });

  it("ignores changes to ignored fields only, clears redo on a new change, and keeps at most LIMIT steps", () => {
    expect(recordChange(EMPTY, { updatedAt: "1" }, { updatedAt: "2" }, 0, ["updatedAt"])).toBe(EMPTY);
    const h = recordChange(EMPTY, { n: 1 }, { n: 2 }, 0);
    const u = undoStep(h, { n: 2 });
    expect(recordChange(u.history, { n: 1 }, { n: 3 }, 5000).redo).toHaveLength(0);
    let many = EMPTY;
    for (let i = 0; i < LIMIT + 5; i++) many = recordChange(many, { n: i }, { n: i + 1 }, i * 10 * MERGE_MS);
    expect(many.undo).toHaveLength(LIMIT);
    expect(undoStep(EMPTY, {}).next).toBeUndefined();
    expect(changedKeys({ a: 1, b: 2 }, { a: 1, c: 3 })).toEqual(["b", "c"]);
  });

  it("reads Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y", () => {
    const k = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) =>
      undoKeyOf({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });
    expect(k("z", { ctrlKey: true })).toBe("undo");
    expect(k("z", { metaKey: true })).toBe("undo");
    expect(k("Z", { ctrlKey: true, shiftKey: true })).toBe("redo");
    expect(k("y", { ctrlKey: true })).toBe("redo");
    expect(k("z")).toBeUndefined();
    expect(k("z", { ctrlKey: true, altKey: true })).toBeUndefined();
  });
});
