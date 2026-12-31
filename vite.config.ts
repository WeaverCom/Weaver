/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { readdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import process from "node:process";
import { allLicenses } from "./scripts/licenses.ts";
import { buildConstants, modernFonts } from "./scripts/build-constants.ts";
import { listingOf } from "./src/core/listing.ts";
const host = process.env.TAURI_DEV_HOST;
/** Web build for GitHub Pages: served under /<repo>/ and protected by a CSP meta tag (Tauri sets its own CSP). */
const pages = process.env.WEAVER_PAGES === "1";

// Pages can't send headers, so the web build carries its policy in the page. Same rules as the desktop app:
// no inline or remote scripts; network only over https (the user's own AI provider, Firebase) or to a local
// model server the user runs.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self' https: http://localhost:* http://127.0.0.1:*",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");
/**
 * Which commit the website was built from ("2026-12-25 bdaa3cf"): it changes more often than the version number.
 * It goes in the page and not in the code, so a commit that changes nothing in the app isn't a new version to offer.
 */
const build = () => {
  try {
    return execFileSync("git", ["log", "-1", "--format=%cs %h", "--abbrev=7"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return ""; // not a git checkout
  }
};
const pagesHeaders = (): Plugin => ({
  name: "weaver-pages-csp",
  transformIndexHtml: (html) =>
    html.replace(
      '<meta charset="UTF-8" />',
      `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n    <meta name="referrer" content="no-referrer" />\n    <link rel="manifest" href="manifest.webmanifest" />\n    <meta name="weaver-build" content="${build()}" />\n    <link rel="apple-touch-icon" href="icon-512.png" />`,
    ),
});

// https://vite.dev/config/
// The website works offline and can be installed: a manifest, and a service worker that keeps this build's
// files. Generated at build time so it lists exactly the files of the build; a new deploy gets a new cache.
const offline = (): Plugin => ({
  name: "weaver-offline",
  apply: "build",
  generateBundle(_, bundle) {
    const files = Object.keys(bundle).filter((f) => !f.endsWith(".map"));
    const version = createHash("sha256").update(files.sort().join("\n")).digest("hex").slice(0, 12);
    this.emitFile({
      type: "asset",
      fileName: "manifest.webmanifest",
      source: JSON.stringify({
        name: "Weaver",
        short_name: "Weaver",
        description: "Local-first character builder for 5th Edition fantasy games.",
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#1735ff",
        theme_color: "#1735ff",
        icons: [
          { src: "logo.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "favicon.png", sizes: "128x128", type: "image/png", purpose: "any" },
        ],
      }),
    });
    this.emitFile({
      type: "asset",
      fileName: "sw.js",
      source: `// Weaver offline cache, build ${version}. Pages are served network-first (new deploys show up at once),
// hashed assets cache-first; fonts and sounds are cached the first time they're used. Only this site's own files are
// cached; requests to other sites (the user's AI provider, Firebase) never pass through here.
// Earlier builds' caches stay while a page from before the deploy may still be open: the site no longer has the
// files that page hasn't loaded yet. They go once a page of this build is the only one open.
const CACHE = "weaver-${version}";
const FILES = ${JSON.stringify(["./", "theme-init.js", "favicon.png", "logo.svg", "icon-512.png", "manifest.webmanifest", ...files.filter((f) => f !== "index.html" && !/\.(woff2?|ttf)$/.test(f) && !/\/audio-/.test(f))])};
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => (f.startsWith("assets/") ? f : new Request(f, { cache: "no-cache" }))))));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(self.clients.claim());
});
// A page sends the paths of the scripts and styles it runs on, and is told whether they are this build's.
// Its fonts are kept too: on a first visit they load before this worker can see them.
const keepFonts = async (fonts) => {
  const cache = await caches.open(CACHE);
  await Promise.all(fonts.map(async (f) => (await cache.match(f)) || cache.add(f).catch(() => undefined)));
};
self.addEventListener("message", (e) => {
  if (e.data?.type === "weaver-fonts") e.waitUntil(keepFonts(e.data.fonts));
  if (e.data?.type !== "weaver-build" || !e.ports[0]) return;
  const mine = new Set(FILES.map((f) => new URL(f, self.registration.scope).pathname));
  const current = e.data.files.every((f) => mine.has(f));
  e.ports[0].postMessage(current);
  if (!current) return;
  // Only now, with the page loaded: a reload that's under way when workers switch can hang for good.
  self.skipWaiting();
  e.waitUntil(
    (async () => {
      await keepFonts(e.data.fonts);
      if (self.registration.waiting || (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).length > 1) return;
      for (const k of await caches.keys()) if (k.startsWith("weaver-") && k !== CACHE) await caches.delete(k);
    })(),
  );
});
// This build's files first, then those an earlier build left for its open pages.
const cached = async (request) => (await (await caches.open(CACHE)).match(request)) || caches.match(request);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          if (r.ok) {
            const copy = r.clone();
            caches.open(CACHE).then((c) => c.put("./", copy));
          }
          return r;
        })
        .catch(() => cached("./")),
    );
    return;
  }
  e.respondWith(
    cached(e.request).then(
      (hit) =>
        hit ||
        fetch(e.request).then((r) => {
          if (r.ok && url.pathname.includes("/assets/")) {
            const copy = r.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return r;
        }),
    ),
  );
});
`,
    });
  },
});

/**
 * The list Weaver up to 0.5 reads: the example packs, published with the website so those versions still find them. What
 * people share goes to github.com/WeaverCom/community, the one read now (core/registryClient.ts).
 */
const packList = (): Plugin => ({
  name: "weaver-pack-list",
  apply: "build",
  generateBundle() {
    const dir = new URL("./examples/packs/", import.meta.url);
    const packs = readdirSync(dir)
      .sort()
      .map((name) => {
        const source = readFileSync(new URL(`${name}/pack.json`, dir));
        const pack = JSON.parse(source.toString());
        const file = `${pack.manifest.id}-${pack.manifest.version}.json`;
        this.emitFile({ type: "asset", fileName: `registry/${file}`, source });
        return listingOf(pack, file, createHash("sha256").update(source).digest("hex"));
      });
    this.emitFile({ type: "asset", fileName: "registry/index.json", source: JSON.stringify({ format: "weaver.registry", version: 1, name: "Weaver community", packs }, null, 2) });
  },
});

export default defineConfig(() => ({
  plugins: [react(), tailwindcss(), modernFonts(), allLicenses(), ...(pages ? [pagesHeaders(), offline(), packList()] : [])],
  base: process.env.WEAVER_BASE ?? "/",
  // Unit tests only; e2e/ is run by Playwright.
  test: { exclude: ["**/node_modules/**", "e2e/**", "private-scripts/**"] },
  define: buildConstants(),
  // The dev server looks for libraries from the app's page only, not from every HTML file in the folder.
  optimizeDeps: { entries: ["index.html"] },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // The licenses of every library bundled into the app, as licenses.md next to index.html (their notices must ship with each copy).
  build: {
    license: { fileName: "licenses.md" },
    // Recordings get a name of their own, so the offline cache can leave them until they're played.
    rolldownOptions: { output: { chunkFileNames: (c: { facadeModuleId?: string | null }) => (/\.mp3\?/.test(c.facadeModuleId ?? "") ? "assets/audio-[name]-[hash].js" : "assets/[name]-[hash].js") } },
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`, and files that aren't the app's
      ignored: ["**/src-tauri/**", "**/private-data/**"],
    },
  },
}));
