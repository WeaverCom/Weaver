/**
 * Writes src/i18n/locales/en.json from the interface text in the code. Run it after adding or changing
 * text (`npm run i18n`) and commit the result: translation tools (Weblate) pick up new text from it.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { englishSource } from "./i18n-keys";

const root = join(import.meta.dirname, "..");
writeFileSync(join(root, "src/i18n/locales/en.json"), `${JSON.stringify(englishSource(join(root, "src")), null, 2)}\n`);
