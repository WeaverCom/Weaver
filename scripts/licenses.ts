// licenses.md: every notice that must travel with a copy of the app, in one file. The build writes the bundled
// scripts' licenses there; this adds Weaver's third-party notices, and the licenses of the fonts and styles that
// src/index.css brings in, which the build doesn't list. scripts/rust-licenses.ts adds the desktop shell's libraries.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));

/** The packages a stylesheet imports: `@import "@fontsource/alegreya/500.css"` is "@fontsource/alegreya". */
export const stylePackages = (css: string): string[] => [...new Set([...css.matchAll(/^@import\s+"((?:@[\w.-]+\/)?[\w-][\w.-]*)/gm)].map((m) => m[1]))];

function packageLicense(name: string): string {
  const dir = join(root, "node_modules", name);
  const { version, license } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { version: string; license: string };
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  if (!file) throw new Error(`${name} has no license file, and its license must be in licenses.md`);
  return `## ${name} - ${version} (${license})\n\n${readFileSync(join(dir, file), "utf8").trim()}\n`;
}

export const allLicenses = (): Plugin => ({
  name: "weaver-all-licenses",
  apply: "build",
  writeBundle({ dir }) {
    const file = join(dir ?? "", "licenses.md");
    if (!dir || !existsSync(file)) throw new Error("The build wrote no licenses.md to add the other notices to");
    const styles = stylePackages(readFileSync(join(root, "src/index.css"), "utf8")).map(packageLicense);
    const notices = readFileSync(join(root, "THIRD_PARTY_NOTICES.md"), "utf8").trim();
    writeFileSync(file, `${notices}\n\n${readFileSync(file, "utf8").trim()}\n\n# Fonts and styles\n\n${styles.join("\n")}`);
  },
});
