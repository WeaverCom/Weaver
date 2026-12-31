// Before there's something to show: Weaver opening, a screen being fetched, and Weaver unable to start.
import { expect, test, type Page } from "@playwright/test";

const SIZES = { computer: { width: 1280, height: 800 }, phone: { width: 360, height: 740 } };
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e-screenshots/loading-${name}.png` });

for (const [name, viewport] of Object.entries(SIZES)) {
  test.describe(name, () => {
    test.use({ viewport });
    test("Weaver opening, and a screen being fetched", async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem("weaver.webNoticeSeen", "1");
        // Storage that takes its time to say what it has, until the test says so.
        const open = IDBFactory.prototype.open;
        const waiting: (() => void)[] = [];
        IDBFactory.prototype.open = function (...args) {
          const request = open.apply(this, args);
          if (args[0] !== "weaver-characters") return request;
          request.addEventListener("success", (e) => {
            if (!e.isTrusted) return;
            e.stopImmediatePropagation();
            waiting.push(() => request.dispatchEvent(new Event("success")));
          });
          return request;
        };
        Object.assign(window, {
          goOn: () => {
            IDBFactory.prototype.open = open;
            for (const go of waiting) go();
          },
        });
      });
      await page.goto("./");
      const loading = page.getByRole("status").filter({ hasText: "Loading your characters and packs…" });
      await expect(loading.locator('[data-stitched="title"]')).toBeVisible();
      await page.waitForTimeout(1600);
      await shot(page, name);
      expect(await fits(page)).toBe(true);

      let fetched = () => {};
      const held = new Promise<void>((go) => (fetched = go));
      await page.route(/HelpView.*\.js/, async (route) => {
        await held;
        await route.continue();
      });
      await page.evaluate(() => (window as unknown as { goOn: () => void }).goOn());
      if (name === "phone") await page.getByRole("button", { name: "Open menu" }).click();
      await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Help" }).click();
      await expect(page.getByRole("status").filter({ hasText: /^Loading…$/ })).toBeVisible();
      await page.waitForTimeout(1000);
      await shot(page, `screen-${name}`);
      fetched();
      await expect(page.getByRole("heading", { name: "Help", exact: true }).last()).toBeVisible();
    });

    test("Weaver that can't start says why, and can be reloaded", async ({ page }) => {
      await page.addInitScript(() => {
        IDBFactory.prototype.open = () => {
          throw new Error("The storage is blocked.");
        };
      });
      await page.goto("./");
      await expect(page.getByRole("heading", { name: "Weaver could not start" })).toBeVisible();
      await expect(page.getByRole("alert")).toHaveText("The storage is blocked.");
      await expect(page.getByRole("button", { name: "Reload" })).toBeInViewport();
      await page.waitForTimeout(1600);
      await shot(page, `error-${name}`);
      expect(await fits(page)).toBe(true);
    });
  });
}
