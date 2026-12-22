/**
 * `npm run changelog`: moves the fragments in changelog.d/ into CHANGELOG.md's "Unreleased" section and
 * removes them (see changelog-lib.ts). `npm run changelog -- --check` only checks the fragments (CI).
 */
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { applyFragments } from "./changelog-lib";

const root = join(import.meta.dirname, "..");
const dir = join(root, "changelog.d");
const files = readdirSync(dir).filter((f) => f !== "README.md" && !f.startsWith("."));
const fragments = files.map((file) => ({ file, text: readFileSync(join(dir, file), "utf8") }));
const changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");
const next = applyFragments(changelog, fragments);
if (process.argv.includes("--check")) {
  console.log(`${fragments.length} changelog fragment(s) are fine.`);
} else {
  writeFileSync(join(root, "CHANGELOG.md"), next);
  for (const f of files) rmSync(join(dir, f));
  console.log(`Moved ${fragments.length} fragment(s) into CHANGELOG.md.`);
}
