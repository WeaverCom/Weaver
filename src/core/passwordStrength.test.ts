import { describe, expect, it } from "vitest";
import { passwordStrength } from "./passwordStrength";

describe("password strength", () => {
  it("turns down common passwords and patterns, and takes a few unrelated words", async () => {
    for (const weak of ["password123", "Password1!", "qwertyuiop", "dragon2024", "aaaaaaaaaaaa", "weaver2026!", "senhasegura1", "contraseña123"])
      expect((await passwordStrength(weak)).ok, weak).toBe(false);
    expect((await passwordStrength("lantern copper wolf meadow")).ok).toBe(true);
    // Looks clever, but crackers try exactly these substitutions.
    expect((await passwordStrength("Tr0ub4dor&3")).ok).toBe(false);
  });
  it("counts the person's own words as weak", async () => {
    expect((await passwordStrength("Leonardo1987", ["Leonardo"])).ok).toBe(false);
  });
});
