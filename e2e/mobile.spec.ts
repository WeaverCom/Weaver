// The website on a phone: every main screen fits the width (no sideways scrolling) and is usable through the
// menu. Screenshots of each screen go to the CI artifact.
import { newCharacter, pickPlace } from "./menus";
import { expect, test, type Page } from "@playwright/test";

// Reduced motion so screenshots never catch a sheet or dialog halfway through its fade-in.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" });

const shots = "e2e-screenshots";

async function go(page: Page, name: string) {
  await page.getByRole("button", { name: "Open menu" }).click();
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .click();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
}

/** Nothing wider than the screen: the page itself never scrolls sideways. */
async function fits(page: Page, what: string) {
  // Against the screen's own width: a phone widens its window (and shrinks everything) to fit what overflows.
  const width = page.viewportSize()?.width ?? 0;
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll, `${what} is wider than the phone screen`).toBeLessThanOrEqual(width + 1);
}

/**
 * Scrolled to the end, no button or box is hidden under the bottom bar, the dice button or anything else that
 * floats: the last thing on the screen can still be tapped. (Things scrolled up under the top bar are fine.)
 */
async function reachable(page: Page, what: string) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(100);
  const covered = await page.evaluate(() => {
    const top = document.querySelector("header.sticky")?.getBoundingClientRect().bottom ?? 0;
    const out: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>("main button, main input, main select, main textarea, main a[href], main [role=combobox]")) {
      const b = e.getBoundingClientRect();
      // Not drawn at all (inside a closed disclosure, hidden, see-through): nothing to cover.
      if (b.width < 2 || b.height < 2 || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.closest("details:not([open]) > :not(summary)")) continue;
      const x = b.left + b.width / 2;
      const y = b.top + b.height / 2;
      if (y <= top || y >= innerHeight || x <= 0 || x >= innerWidth) continue;
      // Clipped away by a box that scrolls inside itself: not on screen, so not covered either.
      let clipped = false;
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        if (getComputedStyle(p).overflow === "visible") continue;
        const r = p.getBoundingClientRect();
        if (y < r.top || y > r.bottom || x < r.left || x > r.right) clipped = true;
      }
      if (clipped) continue;
      const hit = document.elementFromPoint(x, y);
      // A message that pops up goes away by itself, and can be closed.
      if (hit?.closest("[data-sonner-toast]")) continue;
      if (hit && !e.contains(hit) && !hit.contains(e))
        out.push(`${(e.getAttribute("aria-label") || e.textContent || e.tagName).trim().slice(0, 40)} under ${(hit.getAttribute("aria-label") || hit.tagName).slice(0, 40)}`);
    }
    return out;
  });
  expect(covered, `${what}: something floats over the end of the screen`).toEqual([]);
  await page.evaluate(() => window.scrollTo(0, 0));
}

test("main screens fit a phone", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await page.getByRole("heading", { name: "The whole table, one thread." }).waitFor();
  await fits(page, "Welcome");
  await page.screenshot({ path: `${shots}/phone-welcome.png` });

  await newCharacter(page);
  await expect(page.getByRole("tab", { name: /Build/ })).toBeVisible();
  await fits(page, "Character builder");
  await page.screenshot({ path: `${shots}/phone-character.png`, fullPage: true });

  // Build, Sheet and Play live in a bar at the bottom of a phone screen.
  const bar = page.getByRole("navigation", { name: "View" });
  await expect(bar).toBeVisible();
  const box = await bar.boundingBox();
  expect(box && box.y + box.height).toBeGreaterThanOrEqual(844 - 1);

  await page.getByRole("tab", { name: /Sheet/ }).click();
  await fits(page, "Character sheet");
  await reachable(page, "Character sheet");
  await page.screenshot({ path: `${shots}/phone-sheet.png`, fullPage: true });

  // The whole table journey: a ready character, then every Play section.
  await page.getByRole("tab", { name: /Build/ }).click();
  await page.getByRole("button", { name: "Quick build" }).click();
  await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
  await page.getByRole("option", { name: /^Bard/ }).click();
  await page.getByRole("button", { name: "Build me a ready character" }).click();
  await fits(page, "Ready character");
  await reachable(page, "Build");
  await page.getByRole("tab", { name: /Play/ }).click();
  const sections = page.getByRole("tablist", { name: "Play sections" }).getByRole("tab");
  for (let i = 0; i < (await sections.count()); i++) {
    const tab = sections.nth(i);
    const name = (await tab.textContent())?.trim() ?? String(i);
    await tab.click();
    // The chosen section scrolls into view inside the row; the page itself never gets wider.
    await expect(tab).toBeInViewport();
    await fits(page, `Play: ${name}`);
    await reachable(page, `Play: ${name}`);
  }
  await page.screenshot({ path: `${shots}/phone-play.png` });

  await go(page, "Compendium");
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("Fireball");
  await fits(page, "Compendium");
  await page.getByRole("list", { name: "Results" }).getByRole("button").first().click();
  await expect(page.getByRole("dialog").getByText(/8d6/).first()).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}/phone-compendium.png` });
  await page.keyboard.press("Escape");

  await go(page, "Campaigns");
  await page.getByRole("button", { name: "New campaign" }).first().click();
  await page.getByRole("dialog").getByRole("textbox").first().fill("Phone test");
  await page.getByRole("button", { name: "Create" }).click();
  await fits(page, "Campaign");
  await pickPlace(page, "Campaign section", "World");
  await page.getByRole("button", { name: "Start with suggested types" }).click();
  await page.getByRole("combobox", { name: "New entry" }).click();
  await page.getByRole("option").first().click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("The Windward Lowlands of the realm and beyond");
  await fits(page, "World");
  await reachable(page, "World");
  await pickPlace(page, "Campaign section", "Combat");
  // Back to a world with an entry open: the page starts at its top, not at the entry in the list. (A short screen, so the entry is below it.)
  const size = page.viewportSize()!;
  await page.setViewportSize({ ...size, height: 480 });
  await pickPlace(page, "Campaign section", "World");
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.setViewportSize(size);
  await pickPlace(page, "Campaign section", "Combat");
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("Goblin Warrior");
  await page
    .getByRole("button", { name: /to the fight/ })
    .first()
    .click();
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("");
  await fits(page, "Combat");
  await reachable(page, "Combat");
  await page.screenshot({ path: `${shots}/phone-combat.png`, fullPage: true });

  for (const name of ["Packs", "Workshop", "Settings", "Help"]) {
    await go(page, name);
    await fits(page, name);
    await reachable(page, name);
  }
  await page.screenshot({ path: `${shots}/phone-settings.png`, fullPage: true });
});

test("a long pick list moves with a finger", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("./");
  await newCharacter(page);
  await page.getByRole("button", { name: "Quick build" }).click();
  await page.getByRole("combobox", { name: "Class for a quick start" }).tap();
  const list = page.locator("[data-radix-select-viewport]");
  await expect(list).toBeVisible();
  // A finger moves it a little at a time, with nothing under a pointer.
  const left = () =>
    list.evaluate(async (e) => {
      for (let i = 0; i < 30; i++) {
        e.scrollTop += 8;
        await new Promise(requestAnimationFrame);
      }
      return e.scrollHeight - e.clientHeight - e.scrollTop;
    });
  expect(await list.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeGreaterThan(8);
  expect(await left()).toBeLessThan(2);
  await page.getByRole("option", { name: "Wizard" }).tap();
  await expect(page.getByRole("combobox", { name: "Class for a quick start" })).toContainText("Wizard");
});
