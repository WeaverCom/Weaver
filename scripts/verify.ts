// The checks CI runs, all at once, saying only what failed.
//   npm run verify                      types, lint, unit tests, audits (seconds)
//   npm run verify -- calendar picker   also the browser tests in those e2e files
//   npm run verify -- e2e               also every browser test
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import process from "node:process";
import { chromium } from "@playwright/test";

const env = { ...process.env };
function run(name: string, command: string, args: string[]): Promise<boolean> {
  const start = performance.now();
  return new Promise((done) => {
    let out = "";
    const child = spawn(command, args, { env });
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const end = (ok: boolean) => {
      console.log(`${ok ? "ok  " : "FAIL"} ${name} (${((performance.now() - start) / 1000).toFixed(1)}s)`);
      if (!ok) console.log(out.trimEnd());
      done(ok);
    };
    child.on("error", (e) => {
      out += String(e);
      end(false);
    });
    child.on("close", (code) => end(code === 0));
  });
}
const npx = (name: string, ...args: string[]) => run(name, "npx", ["--no-install", ...args]);

const specs = process.argv.slice(2);
const checks = [
  npx("types", "tsc", "--noEmit"),
  npx("lint and formatting", "biome", "ci", "--colors=off"),
  npx("unit tests", "vitest", "run", "--reporter=dot"),
  npx("network audit", "tsx", "scripts/check-network.ts"),
  npx("changelog", "tsx", "scripts/changelog.ts", "--check"),
  npx("packs", "tsx", "scripts/validate-packs.ts"),
];
let ok = (await Promise.all(checks)).every(Boolean);

// Browser tests only once the rest is right: they take the longest.
if (ok && specs.length) {
  Object.assign(env, { WEAVER_PAGES: "1", WEAVER_BASE: "/" });
  ok = await npx("website build", "vite", "build");
  if (ok) {
    if (!env.WEAVER_CHROMIUM && !existsSync(chromium.executablePath())) {
      // No browser from Playwright (NixOS can't run it): use the system's, without library paths meant for other programs.
      const found = spawnSync("which", ["chromium"], { encoding: "utf8" }).stdout.trim();
      if (found) env.WEAVER_CHROMIUM = found;
    }
    if (env.WEAVER_CHROMIUM) delete env.LD_LIBRARY_PATH;
    ok = await npx("browser tests", "playwright", "test", "--reporter=line", ...(specs.includes("e2e") ? [] : specs));
  }
}
process.exit(ok ? 0 : 1);
