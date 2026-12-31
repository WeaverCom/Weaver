import { describe, expect, it } from "vitest";
import en from "./en";
import pt from "./pt";
import es from "./es";
import type { Block, GuideText } from "./types";

/** The parts of a guide that must match across languages: steps, their buttons, help topics, table sizes. */
const shape = (g: GuideText) => {
  const blocks = (b: Block[]): unknown[] =>
    b.map((x) =>
      "fold" in x
        ? ["fold", ...blocks(x.body)]
        : "action" in x
          ? `action:${x.action}`
          : "table" in x
            ? `table:${x.table.head.length}x${x.table.rows.length}`
            : "services" in x
              ? "services"
              : "ol" in x
                ? `ol:${x.ol.length}`
                : "ul" in x
                  ? `ul:${x.ul.length}`
                  : Object.keys(x)[0],
    );
  return {
    folder: g.folder.map((s) => blocks(s.body)),
    firebase: g.firebase.map((s) => blocks(s.body)),
    personal: g.personal.map((s) => blocks(s.body)),
    help: g.help.map((h) => [h.id, ...blocks(h.body)]),
  };
};

describe("in-app guides", () => {
  it("say the same thing in every language", () => {
    expect(shape(pt)).toEqual(shape(en));
    expect(shape(es)).toEqual(shape(en));
  });
  it("keep **bold** marks paired", () => {
    for (const g of [en, pt, es]) expect((JSON.stringify(g).match(/\*\*/g) ?? []).length % 2).toBe(0);
  });
});
