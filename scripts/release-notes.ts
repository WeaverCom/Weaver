/** `npm run -s release-notes`: this version's notes as the app shows them. The Release workflow puts them in the update file. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { whatsNew } from "../src/core/releaseNotes";

const root = join(import.meta.dirname, "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };
console.log(whatsNew(readFileSync(join(root, "docs/releases", `${version}.md`), "utf8")));
