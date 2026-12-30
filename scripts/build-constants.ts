/** What the code learns at build time (declared in src/vite-env.d.ts). */
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

/** The packs that ship inside Weaver, by folder in packs/. Named one by one, so nothing else left there is built in. */
const SHIPPED = ["srd-5-1", "srd-5-2", "vow-and-thread"];

const json = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

export const buildConstants = () => ({
  __APP_VERSION__: JSON.stringify(json("../package.json").version),
  __BUNDLED_PACKS__: JSON.stringify(
    SHIPPED.map((folder) => {
      const { id, version } = json(`../packs/${folder}/pack.json`).manifest;
      return { folder, id, version };
    }),
  ),
});

/** Font packages list each font as WOFF2 and as WOFF, for browsers from before 2016 that can't run Weaver: only the first is shipped. */
export const modernFonts = (): Plugin => ({
  name: "weaver-modern-fonts",
  enforce: "pre",
  transform: (code, id) => (/\.css$/.test(id) ? code.replace(/,\s*url\([^)]*\.woff\)\s*format\((["'])woff\1\)/g, "") : undefined),
});
