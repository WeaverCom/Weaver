import { describe, expect, it } from "vitest";
import { traitLevel } from "./schema";

describe("trait unlock level", () => {
  it("uses the trait's own level first", () => {
    expect(traitLevel({ level: 5, description: "Starting at 3rd level, you can fly." })).toBe(5);
  });
  it("reads it from the text when the pack only says it in words", () => {
    expect(traitLevel({ description: "Starting at 3rd level, you can cast the gust of wind spell with this trait." })).toBe(3);
    expect(traitLevel({ description: "When you reach character level 5, you can channel draconic magic." })).toBe(5);
    expect(traitLevel({ description: "Once you reach 3rd level, you can cast Hellish Rebuke." })).toBe(3);
  });
  it("is 1 otherwise, including levels mentioned later in the text", () => {
    expect(traitLevel({ description: "You can breathe air and water." })).toBe(1);
    expect(traitLevel({ description: "You know the light cantrip. When you reach 3rd level, you can cast faerie fire." })).toBe(1);
  });
});
