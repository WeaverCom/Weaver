// A new version of the website while Weaver is open (found on coming back, offered, never forced), using it
// without internet, and installing it on a phone.
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { newCharacter } from "./menus";

const dist = join(import.meta.dirname, "../dist");
const types: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
  ".woff2": "font/woff2",
};
const read = (file: string) => readFileSync(join(dist, file));
const css = /assets\/index-[\w-]+\.css/.exec(read("index.html").toString())![0];
const nextCss = "assets/index-next.css";

/** Serves the build; `deployed` switches to a later one, whose stylesheet has another name and the old one is gone. */
function site() {
  const state = { deployed: false, down: false, errors: 0 };
  const server: Server = createServer((req, res) => {
    const file = new URL(req.url!, "http://x").pathname.slice(1) || "index.html";
    if (state.down) return void req.socket.destroy();
    // A download that never ends.
    if (file === "assets/endless") return void res.writeHead(200).write("…");
    if (state.deployed && file === nextCss && state.errors-- > 0) return void res.writeHead(503).end();
    try {
      if (state.deployed && file === css) throw new Error("gone");
      let body: Buffer | string = read(state.deployed && file === nextCss ? css : file);
      if (state.deployed && (file === "index.html" || file === "sw.js"))
        body = body
          .toString()
          .replaceAll(css, nextCss)
          .replace(/const CACHE = "[^"]+"/, 'const CACHE = "weaver-next"');
      res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream", "Cache-Control": "max-age=600" }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return { state, server };
}

/** Runs `use` with the site served, Weaver open on it and its offline worker ready. */
async function withSite(page: Page, use: (state: ReturnType<typeof site>["state"]) => Promise<void>) {
  const { state, server } = site();
  await new Promise<void>((done) => server.listen(0, "localhost", done));
  try {
    await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
    await page.goto(`http://localhost:${(server.address() as AddressInfo).port}/`);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await use(state);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

for (const [device, viewport] of [
  ["computer", { width: 1280, height: 800 }],
  ["phone", { width: 360, height: 740 }],
] as const)
  test.describe(device, () => {
    test.use({ viewport, serviceWorkers: "allow", reducedMotion: "reduce" });
    test("a new version is offered on coming back", async ({ page }) => {
      await withSite(page, async (state) => {
        const message = page.locator("[data-sonner-toast]").filter({ hasText: "A new version of Weaver is ready" });
        const caches = () => page.evaluate(() => window.caches.keys());
        const [before] = await caches();

        state.deployed = true;
        await page.clock.setFixedTime(Date.now() + 11 * 60 * 1000);
        await expect(message).toHaveCount(0);
        await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        await expect(message).toBeVisible();
        await page.screenshot({ path: `e2e-screenshots/website-update-${device}.png` });
        // The open page can still get its own files, though the site no longer has them.
        expect(await caches()).toEqual([before, "weaver-next"]);
        expect(await page.evaluate(async (f) => (await fetch(f)).ok, css)).toBe(true);

        await message.getByRole("button", { name: "Reload" }).click();
        await expect(page.locator(`link[href$="${nextCss}"]`)).toHaveCount(1);
        await expect(message).toHaveCount(0);
        // The older version's files go by the next visit at the latest.
        const address = page.url();
        await page.goto("about:blank");
        await page.goto(address);
        await expect.poll(caches).toEqual(["weaver-next"]);
        await expect(message).toHaveCount(0);
      });
    });

    for (const ends of [false, true])
      test(`a download still going doesn't hold the new version back${ends ? ", also when it ends at that moment" : ""}`, async ({ page }) => {
        await withSite(page, async (state) => {
          await page.evaluate(() => {
            const stop = new AbortController();
            Object.assign(window, { stop });
            void fetch("assets/endless", { signal: stop.signal })
              .then((r) => r.text())
              .catch(() => undefined);
          });
          state.deployed = true;
          await page.evaluate(() => window.dispatchEvent(new Event("online")));
          const reload = page.locator("[data-sonner-toast]").getByRole("button", { name: "Reload" });
          await expect(reload).toBeVisible();
          expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state)).toBe("installed");
          await reload.evaluate((button: HTMLElement, ends) => {
            button.click();
            if (ends) (window as unknown as { stop: AbortController }).stop.abort();
          }, ends);
          await expect(page.locator(`link[href$="${nextCss}"]`)).toHaveCount(1);
        });
      });

    test("a download of the new version that breaks off is tried again", async ({ page }) => {
      await withSite(page, async (state) => {
        state.errors = 1;
        state.deployed = true;
        await page.evaluate(() => window.dispatchEvent(new Event("online")));
        await expect(page.locator("[data-sonner-toast]").filter({ hasText: "A new version of Weaver is ready" })).toBeVisible({ timeout: 15_000 });
      });
    });

    test("opened without internet, it says it may be out of date, and checks once back", async ({ page, context }) => {
      await withSite(page, async (state) => {
        const warning = page.locator("[data-sonner-toast]").filter({ hasText: "may be out of date" });
        // Every font the page loaded is kept, though they loaded before the offline worker was there.
        const missing = () =>
          page.evaluate(async () => {
            const fonts = performance.getEntriesByType("resource").filter((r) => r.name.endsWith(".woff2"));
            const kept = await Promise.all(fonts.map((r) => caches.match(r.name)));
            return fonts.length ? kept.filter((k) => !k).length : -1;
          });
        // Only once the whole page is there: until then it hasn't asked for all its fonts.
        await expect(page.getByRole("heading", { name: "The whole table, one thread." })).toBeVisible();
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await expect.poll(missing).toBe(0);
        // The browser's offline switch doesn't reach the offline worker, so the site goes away too.
        state.down = true;
        await context.setOffline(true);
        await page.reload();
        await expect(page.getByRole("heading", { name: "The whole table, one thread." })).toBeVisible();
        await expect.poll(() => page.evaluate(() => [...document.fonts].filter((f) => f.status === "error").map((f) => f.family))).toEqual([]);
        // Checked moments ago: only the quiet line, no message.
        await expect(warning).toHaveCount(0);
        await page.evaluate(() => localStorage.setItem("weaver.updates.lastCheck", String(Date.now() - 2 * 24 * 60 * 60 * 1000)));
        await page.reload();
        await expect(warning).toBeVisible();
        await page.screenshot({ path: `e2e-screenshots/offline-version-${device}.png` });
        await warning.getByRole("button", { name: /close/i }).click();
        if (device === "phone") await page.getByRole("button", { name: "Open menu" }).click();
        await page.getByRole("button", { name: "Offline: may be out of date" }).click();
        const main = page.getByRole("main");
        await expect(main.getByText("This version of Weaver may be out of date")).toBeVisible();
        await expect(main.getByText(/Version \d+\.\d+\.\d+ \(\d{4}-\d\d-\d\d [0-9a-f]{7}\)/)).toBeVisible();
        await page.screenshot({ path: `e2e-screenshots/offline-version-settings-${device}.png` });

        state.down = false;
        state.deployed = true;
        await context.setOffline(false);
        await expect(page.locator("[data-sonner-toast]").filter({ hasText: "A new version of Weaver is ready" })).toBeVisible();
        await expect(main.getByText("This version of Weaver may be out of date")).toHaveCount(0);
      });
    });
  });

test.describe("installing", () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const hint = (page: Page) => page.getByRole("status").filter({ hasText: "Install Weaver on this device" });

  test("a phone is told to install, with the browser's prompt when there is one", async ({ page }) => {
    await page.goto("./");
    // One line, with how to do it a press away.
    expect((await hint(page).boundingBox())!.height).toBeLessThan(60);
    await hint(page).getByRole("button", { name: "How" }).click();
    await expect(page.getByText(/Add to Home screen/).last()).toBeVisible();
    await page.screenshot({ path: "e2e-screenshots/install-how.png" });
    await page.keyboard.press("Escape");
    // One notice at a time.
    await expect(page.getByText("Your data stays in this browser")).toHaveCount(0);
    await page.evaluate(() => {
      const e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: async () => void window.dispatchEvent(new Event("appinstalled")),
        userChoice: Promise.resolve({ outcome: "accepted" }),
      });
      window.dispatchEvent(e);
    });
    await page.screenshot({ path: "e2e-screenshots/install-phone.png" });
    await hint(page).getByRole("button", { name: "Install", exact: true }).click();
    await expect(hint(page)).toHaveCount(0);
  });

  test("dismissed, it stays away", async ({ page }) => {
    await page.goto("./");
    await hint(page).getByRole("button", { name: "Dismiss" }).click();
    await newCharacter(page);
    await expect(page.getByText("Your data stays in this browser")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Your data stays in this browser")).toBeVisible();
    await expect(hint(page)).toHaveCount(0);
  });

  test.describe("iPhone", () => {
    test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
    test("is told about Share, and to take its data along", async ({ page }) => {
      await page.goto("./");
      await hint(page).getByRole("button", { name: "How" }).click();
      await expect(page.getByText(/save a backup first/).last()).toBeVisible();
      await page.screenshot({ path: "e2e-screenshots/install-iphone.png" });
    });
  });
});
