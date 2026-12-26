// Portable build: the whole app in one self-contained HTML file that opens by double-click
// (file://), with no install, server or internet needed. Used for sharing a test copy.
//   npm run build:portable       ->  dist-portable/Weaver.html (the public version)
//   npm run build:portable:full  ->  dist-full/Weaver-full.html, plus the packs in WEAVER_EXTRA_PACKS
//   installed on first start. Kept in its own folder so it can't end up in a public upload by mistake.
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import process from "node:process";
import { allLicenses } from "./scripts/licenses.ts";
import { fileURLToPath } from "node:url";

// index.html loads /theme-init.js and its tab icons from public/, which a file:// page cannot fetch
// (they would point at the root of the disk). Inline them: the script as is, the icons as data URLs.
const inlinePublicFiles = (): Plugin => ({
  name: "weaver-inline-public-files",
  transformIndexHtml(html) {
    const file = (name: string) => readFileSync(fileURLToPath(new URL(`./public/${name}`, import.meta.url)));
    const dataUrl = (name: string, type: string) => `data:${type};base64,${file(name).toString("base64")}`;
    const out = html
      .replace('<script src="/theme-init.js"></script>', `<script>${file("theme-init.js").toString("utf8")}</script>`)
      .replace('href="/logo.svg"', `href="${dataUrl("logo.svg", "image/svg+xml")}"`)
      .replace('href="/favicon.png"', `href="${dataUrl("favicon.png", "image/png")}"`);
    // Anything else still pointing at public/ would be broken in the single file.
    const left = out.match(/(?:src|href)="\/(?!\/)[^"]*"/g);
    if (left) throw new Error(`Portable build: files from public/ not inlined: ${left.join(", ")}`);
    return out;
  },
});

// The licenses of the bundled libraries must travel with every copy, and the portable app is shipped as one
// file: move licenses.md (from build.license) into the page, as a comment at the end of it.
const licensesInPage = (): Plugin => ({
  name: "weaver-licenses-in-page",
  apply: "build",
  enforce: "post",
  writeBundle({ dir }) {
    if (!dir) return;
    const md = join(dir, "licenses.md");
    const page = join(dir, "index.html");
    // An HTML comment can't contain "-->" or "<!--"; break them up so the text can't end it early.
    const text = readFileSync(md, "utf8").replaceAll("-->", "-- >").replaceAll("<!--", "< !--");
    writeFileSync(page, `${readFileSync(page, "utf8")}\n<!--\n${text}\n-->\n`);
    rmSync(md);
  },
});

// WEAVER_EXTRA_PACKS=<dir>: bake every .zip/.json pack under <dir> into src/platform/extraPacks.ts.
const extraPacks = (dir: string | undefined): Plugin => ({
  name: "weaver-extra-packs",
  load(id) {
    if (!dir || !id.replace(/\\/g, "/").endsWith("src/platform/extraPacks.ts")) return null;
    const files: string[] = [];
    const walk = (d: string) => {
      for (const n of readdirSync(d).sort()) {
        const f = join(d, n);
        if (statSync(f).isDirectory()) walk(f);
        else if (/\.(zip|json)$/i.test(n)) files.push(f);
      }
    };
    walk(dir);
    // Keep only pack.json (re-minified) in a fresh zip with a fixed date, under a neutral name, so the
    // build carries no file names, dates or paths from the machine that made it.
    const packs = files.map((f, i) => {
      const raw = readFileSync(f);
      const json = /\.zip$/i.test(f) ? unzipSync(raw, { filter: (e) => e.name === "pack.json" })["pack.json"] : raw;
      if (!json) throw new Error(`${f}: no pack.json`);
      const zip = zipSync({ "pack.json": [strToU8(JSON.stringify(JSON.parse(strFromU8(json)))), { mtime: new Date(1980, 0, 1) }] }, { level: 9 });
      return { file: `pack-${i + 1}.zip`, data: Buffer.from(zip).toString("base64") };
    });
    const buildId = createHash("sha256")
      .update(packs.map((p) => p.data).join())
      .digest("hex")
      .slice(0, 16);
    console.log(`weaver-extra-packs: baking ${packs.length} packs`);
    return `export const EXTRA_PACKS_ID = ${JSON.stringify(buildId)};\nexport const EXTRA_PACKS = ${JSON.stringify(packs)};`;
  },
});

const extra = process.env.WEAVER_EXTRA_PACKS;

export default defineConfig({
  plugins: [react(), tailwindcss(), inlinePublicFiles(), extraPacks(extra), viteSingleFile({ removeViteModuleLoader: true }), allLicenses(), licensesInPage()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version) },
  publicDir: false,
  build: { outDir: extra ? "dist-full" : "dist-portable", emptyOutDir: true, license: { fileName: "licenses.md" }, assetsInlineLimit: () => true, chunkSizeWarningLimit: 100000 },
});
