/**
 * Writes src/i18n/locales/en.json from the interface text in the code. Run it after adding or changing
 * text (`npm run i18n`) and commit the result: translation tools (Weblate) pick up new text from it.
 *
 * It also sorts the translations by key, like en.json, so strings added in different pull requests land in
 * different places in the file instead of all at the end (where they would conflict).
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { englishSource, sortedByKey } from "./i18n-keys";

const root = join(import.meta.dirname, "..");
const locales = join(root, "src/i18n/locales");
const write = (file: string, data: Record<string, unknown>) => writeFileSync(join(locales, file), `${JSON.stringify(data, null, 2)}\n`);
write("en.json", englishSource(join(root, "src")));
for (const file of readdirSync(locales).filter((f) => f.endsWith(".json") && f !== "en.json")) write(file, sortedByKey(JSON.parse(readFileSync(join(locales, file), "utf8"))));
