import { describe, expect, it } from "vitest";
import { entryButtonStyle, onColorValue } from "./icons";

describe("entry colours on buttons", () => {
  it("fill only when asked, with readable text", () => {
    expect(entryButtonStyle({ color: "madder" })).toEqual({ borderColor: "var(--madder)" });
    expect(entryButtonStyle({ color: "#ffe680", colorFill: true })).toEqual({ background: "#ffe680", borderColor: "#ffe680", color: "#1e2246" });
    expect(entryButtonStyle({ color: "#202060", colorFill: true })?.color).toBe("#ffffff");
    expect(entryButtonStyle({ color: "gold", colorFill: true }, true)).toBeUndefined();
    expect(entryButtonStyle({})).toBeUndefined();
    expect(onColorValue("indigo")).toBe("var(--on-indigo)");
  });
});
