import { describe, expect, it } from "vitest";
import { maybeOutdated, needsReminder, newerVersion, REMIND_AFTER_MS } from "./updates";

describe("newerVersion", () => {
  it("compares numerically, not as text", () => {
    expect(newerVersion("0.10.0", "0.9.3")).toBe(true);
    expect(newerVersion("0.2.1", "0.2.1")).toBe(false);
    expect(newerVersion("v0.3.0", "0.2.1")).toBe(true);
    expect(newerVersion("0.2.0", "0.2.1")).toBe(false);
  });
  it("treats a pre-release as older than its release", () => {
    expect(newerVersion("1.0.0", "1.0.0-beta.1")).toBe(true);
    expect(newerVersion("1.0.0-beta.1", "1.0.0")).toBe(false);
  });
});

describe("needsReminder", () => {
  // Tests run outside Tauri and outside a file:// page, where there is nothing to update: never remind there.
  it("stays quiet where Weaver can't be updated", () => {
    expect(needsReminder({ auto: false, lastCheck: null })).toBe(false);
  });
  it("reminds after a week without a check when automatic checks are off", () => {
    const loc = globalThis.location;
    Object.defineProperty(globalThis, "location", { value: { protocol: "file:" }, configurable: true });
    try {
      const now = Date.now();
      expect(needsReminder({ auto: true, lastCheck: null }, now)).toBe(false);
      expect(needsReminder({ auto: false, lastCheck: null }, now)).toBe(true);
      expect(needsReminder({ auto: false, lastCheck: now - REMIND_AFTER_MS + 1000 }, now)).toBe(false);
      expect(needsReminder({ auto: false, lastCheck: now - REMIND_AFTER_MS }, now)).toBe(true);
    } finally {
      Object.defineProperty(globalThis, "location", { value: loc, configurable: true });
    }
  });
});

describe("maybeOutdated", () => {
  const day = 24 * 60 * 60 * 1000;
  it("only when offline and not checked for a day", () => {
    expect(maybeOutdated({ offline: true, lastCheck: 0 }, day)).toBe(true);
    expect(maybeOutdated({ offline: true, lastCheck: 1 }, day)).toBe(false);
    expect(maybeOutdated({ offline: false, lastCheck: 0 }, day)).toBe(false);
    expect(maybeOutdated({ offline: true, lastCheck: null }, day)).toBe(false);
  });
});
