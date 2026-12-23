import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE, parseAppearance } from "./theme";

describe("parseAppearance", () => {
  it("uses the defaults when nothing is saved", () => {
    expect(parseAppearance(null)).toEqual(DEFAULT_APPEARANCE);
  });
  it("reads a saved appearance", () => {
    const a = {
      mode: "dark",
      day: "latte",
      night: "frappe",
      font: "maple",
      size: "large",
      spacing: "relaxed",
      contrast: "high",
      accent: "moss",
      radius: "round",
      motion: "reduce",
      cloth: "twill",
      stitches: "off",
      embroidery: "off",
      festive: "halloween",
      festiveMotion: "off",
    };
    expect(parseAppearance(JSON.stringify(a))).toEqual(a);
  });
  it("ignores unknown values and broken JSON", () => {
    expect(
      parseAppearance(
        JSON.stringify({
          mode: "sepia",
          day: "dracula",
          night: "latte",
          font: "comic",
          size: "huge",
          spacing: "tight",
          contrast: "max",
          accent: "#ff0000",
          radius: "blob",
          motion: "wild",
          cloth: "silk",
          stitches: true,
          embroidery: 1,
          festive: "birthday",
          festiveMotion: "no",
        }),
      ),
    ).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance("{not json")).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance("null")).toEqual(DEFAULT_APPEARANCE);
  });
  it("keeps choices saved by older versions", () => {
    expect(parseAppearance(null, "dark").mode).toBe("dark");
    expect(parseAppearance(JSON.stringify({ mode: "light" }), "dark").mode).toBe("light");
    // One Catppuccin palette with a dark flavor became a day look and a night look.
    expect(parseAppearance(JSON.stringify({ palette: "catppuccin", flavor: "macchiato" }))).toMatchObject({ day: "latte", night: "macchiato" });
    expect(parseAppearance(JSON.stringify({ palette: "weaver", flavor: "frappe" }))).toMatchObject({ day: "weaver", night: "weaver" });
  });
});
