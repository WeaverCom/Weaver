import { describe, expect, it } from "vitest";
import { cut, wrap } from "./poster";

const measure = (s: string) => [...s].length;

describe("words on a picture", () => {
  it("wrap at the width, keep paragraphs, and break what's too long for a line", () => {
    expect(wrap("the bell is gone\nand cold", 9, measure)).toEqual(["the bell", "is gone", "and cold"]);
    expect(wrap("Donaudampfschiff", 5, measure)).toEqual(["Donau", "dampf", "schif", "f"]);
    expect(wrap("  ", 5, measure)).toEqual([]);
  });
  it("say when words are left out", () => {
    expect(cut(["one", "two,", "three"], 2)).toEqual(["one", "two…"]);
    expect(cut(["one"], 2)).toEqual(["one"]);
  });
});
