import { describe, expect, it } from "vitest";
import { insertMention, plainMentions, splitMentions, typingMention } from "./mentions";

describe("references in text", () => {
  it("splits text into plain runs and references", () => {
    expect(splitMentions("Owes @[Harbourmaster] 20 gp, find #[Wand of Embers].")).toEqual([
      "Owes ",
      { trigger: "@", name: "Harbourmaster" },
      " 20 gp, find ",
      { trigger: "#", name: "Wand of Embers" },
      ".",
    ]);
    expect(splitMentions("mail me@[x] or a#[b]")).toEqual(["mail me@[x] or a#[b]"]);
    expect(plainMentions("Owes @[Harbourmaster] 20 gp")).toBe("Owes Harbourmaster 20 gp");
  });

  it("finds the reference being typed at the caret", () => {
    expect(typingMention("Owes @Harb", 10)).toEqual({ trigger: "@", query: "Harb", start: 5 });
    expect(typingMention("Find #wand of", 13)).toEqual({ trigger: "#", query: "wand of", start: 5 });
    expect(typingMention("#", 1)).toEqual({ trigger: "#", query: "", start: 0 });
    expect(typingMention("me@home", 7)).toBeUndefined();
    expect(typingMention("Owes @[Harbourmaster] 2", 23)).toBeUndefined();
    expect(typingMention("# heading", 9)).toBeUndefined();
    expect(typingMention("line @a\nnext", 12)).toBeUndefined();
  });

  it("replaces what was typed with a finished reference", () => {
    expect(insertMention("Owes @Harb now", 5, 10, "@", "Harbourmaster")).toEqual({ text: "Owes @[Harbourmaster]  now", caret: 22 });
  });
});
