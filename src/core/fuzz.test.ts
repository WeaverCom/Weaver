/**
 * Fuzzing with property-based tests: thousands of random and hostile inputs for everything that reads untrusted
 * data (packs, zips, backups, character files, formulas, dice). Each must either succeed or fail with its own
 * friendly error: never crash with something unexpected, and never hang.
 * `fc.assert` answers later: without `await`, a failure would go unnoticed.
 */
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { strToU8, zipSync } from "fflate";
import { importPack, PackImportError } from "./importPack";
import { parseBackup, BackupError } from "./backup";
import { parseCharacterFile, ImportError } from "./exchange";
import { scanValue } from "./packSecurity";
import { evalFormula } from "./formula";
import { parseDice } from "./dice";

/** Sizes are given with `size: "max"`: without it, fast-check stays at about ten characters whatever `maxLength` says. */
const RUNS = {
  numRuns: 300,
  // Told as it was found, with the seed to repeat it: looking for a smaller one can take forever at these sizes.
  endOnFailure: true,
};
const friendly = (e: unknown, ...kinds: (abstract new (...a: never[]) => Error)[]) => kinds.some((k) => e instanceof k);

describe("fuzzing untrusted input", () => {
  it("pack files: random bytes and random JSON are refused cleanly", async () => {
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.uint8Array({ maxLength: 4096, size: "max" }),
          fc.json().map((s) => strToU8(s)),
        ),
        fc.constantFrom("pack.json", "pack.zip"),
        async (bytes, name) => {
          try {
            await importPack(bytes, name);
          } catch (e) {
            expect(friendly(e, PackImportError), String(e)).toBe(true);
          }
        },
      ),
      RUNS,
    );
  });

  it("pack zips: random entries and names are refused cleanly", async () => {
    const entry = fc.tuple(fc.string({ maxLength: 40, size: "max" }), fc.uint8Array({ maxLength: 512, size: "max" }));
    await fc.assert(
      fc.property(fc.array(entry, { maxLength: 6 }), async (entries) => {
        const files = Object.fromEntries(entries.map(([n, b]) => [n || "x", b]));
        let zip: Uint8Array;
        try {
          zip = zipSync(files);
        } catch {
          return; // names the zip library itself won't write
        }
        try {
          await importPack(zip, "pack.zip");
        } catch (e) {
          expect(friendly(e, PackImportError), String(e)).toBe(true);
        }
      }),
      RUNS,
    );
  });

  it("backups and character files: random text and JSON are refused cleanly", async () => {
    await fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 2000, size: "max" }), fc.json()), (text) => {
        try {
          parseBackup(text);
        } catch (e) {
          expect(friendly(e, BackupError), String(e)).toBe(true);
        }
        try {
          parseCharacterFile(text, []);
        } catch (e) {
          expect(friendly(e, ImportError), String(e)).toBe(true);
        }
      }),
      RUNS,
    );
  });

  it("the security scan handles any JSON value, however nested", async () => {
    await fc.assert(
      fc.property(fc.jsonValue({ maxDepth: 60, depthSize: "max" }), (v) => void scanValue(v)),
      RUNS,
    );
  });

  it("formulas and dice: any text gives a result or an error, never an exception", async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 200, size: "max" }), fc.dictionary(fc.stringMatching(/^[a-z][a-z0-9_]{0,8}$/), fc.integer()), (text, vars) => {
        const r = evalFormula(text, vars);
        expect(typeof r.ok).toBe("boolean");
        try {
          parseDice(text);
        } catch (e) {
          expect(e).toBeInstanceOf(Error);
        }
      }),
      { ...RUNS, numRuns: 2000 },
    );
  });
});
