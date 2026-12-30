// The second game that comes with Weaver, from the first page to a fight that's won.
import { expect, test, type Page } from "@playwright/test";
import { pickRules } from "./menus";

test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });
const PHONE = { width: 360, height: 740 };
const PC = { width: 1280, height: 800 };
async function shot(page: Page, name: string) {
  await page.waitForTimeout(300);
  await page.screenshot({ path: `e2e-screenshots/vow-${name}.png` });
  await page.setViewportSize(PHONE);
  // Colours fade from one look to the other.
  await page.waitForTimeout(400);
  await page.screenshot({ path: `e2e-screenshots/vow-${name}-phone.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth), `${name} fits a phone`).toBeLessThanOrEqual(PHONE.width);
  await page.setViewportSize(PC);
}

test("a ready story of the other game: a hero, a vow sworn, a fight and a choice", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("/");
  await nav(page, "Campaigns").click();
  await page.getByRole("button", { name: "Play without a GM" }).click();
  const dialog = page.getByRole("dialog", { name: "New campaign" });
  await dialog.getByRole("radio", { name: /The Silent Well/ }).check();
  await shot(page, "new");
  await dialog.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByRole("region", { name: "The scene" }).getByText("The quiet village")).toBeVisible();
  // Its own words come up, and no fight out of a book of monsters: fights are on the hero's sheet.
  await expect(page.getByRole("button", { name: "A fight" })).toHaveCount(0);
  const log = page.getByRole("region", { name: "The story" });
  for (const draw of ["An idea", "Someone", "A twist"]) await page.getByRole("button", { name: draw, exact: true }).click();
  await expect(log.getByRole("listitem")).toHaveCount(3);
  await shot(page, "story");
  await page.getByRole("button", { name: "Combat", exact: true }).first().click();
  await shot(page, "combat");
  await page
    .getByRole("button", { name: /^Party/ })
    .first()
    .click();
  await shot(page, "party");
  await page.getByRole("button", { name: "Linnet Marsh" }).first().click();
  await shot(page, "card");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();

  // From the story to a hero's own sheet and back: what happens there is known here.
  await page
    .getByRole("button", { name: /^Story/ })
    .first()
    .click();
  const heroes = page.getByRole("region", { name: "Your heroes" });
  await heroes.getByRole("button", { name: "Linnet Marsh" }).click();
  await expect(page.getByRole("textbox", { name: "Character name" })).toHaveValue("Linnet Marsh");
  await page.getByRole("group", { name: "Supply: 5 of 5 left" }).getByRole("button").first().click();
  await shot(page, "hero");
  await page.getByRole("button", { name: "Back to The Silent Well" }).click();
  await page
    .getByRole("button", { name: /^Party/ })
    .first()
    .click();
  await expect(page.getByRole("row", { name: /Linnet Marsh/ }).getByText("4/5")).toBeVisible();
});

test("a hero of one's own, from the first choice to a vow, a move and a fight", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("/");
  await nav(page, "Characters").click();
  await page.getByRole("button", { name: "New character" }).last().click();
  await pickRules(page, /Vow and Thread/);
  await expect(page.getByRole("textbox", { name: "Character name" })).toBeVisible();
  await page.getByRole("textbox", { name: "Character name" }).fill("Wren");
  await page.getByRole("textbox", { name: "In one line" }).fill("A ferry pilot who can't swim");
  await shot(page, "step-1");
  const next = page.getByRole("button", { name: "Next", exact: true });
  await next.click();
  for (const [stat, value] of [
    ["Iron", "3"],
    ["Heart", "2"],
    ["Wits", "2"],
  ]) {
    await page.getByRole("combobox", { name: stat }).click();
    await page.getByRole("option", { name: value, exact: true }).click();
  }
  await shot(page, "step-2");
  await next.click();
  await shot(page, "step-3");
  for (const talent of ["Behind the shield", "Hedge healer", "Red knots"]) {
    await page
      .getByRole("searchbox", { name: /Search/ })
      .or(page.getByRole("textbox", { name: /Search .* options/ }))
      .first()
      .fill(talent);
    await page.getByRole("option", { name: new RegExp(`^${talent}`) }).click();
    await page.getByRole("button", { name: `Add ${talent}` }).click();
  }
  await next.click();
  await shot(page, "step-4");
  await page.getByRole("button", { name: "Ready: let's play" }).click();
  await shot(page, "play");

  /** What the next dice show: the player's, then the two against them. */
  const dice = (...faces: number[]) =>
    page.evaluate((list) => {
      const real = crypto.getRandomValues;
      crypto.getRandomValues = ((a: Uint32Array) => {
        if (!(a instanceof Uint32Array) || a.length !== 1) return real.call(crypto, a);
        a[0] = list.shift()! - 1;
        if (!list.length) crypto.getRandomValues = real;
        return a;
      }) as typeof crypto.getRandomValues;
    }, faces);

  // A vow: a ready one, then the roll that ties the thread.
  const vows = page.getByRole("region", { name: "Vows" });
  await vows.getByRole("button", { name: /^New/ }).click();
  await shot(page, "new-vow");
  await vows.getByRole("textbox", { name: "Vow" }).fill("Bring the ferry bell home");
  await vows.getByRole("button", { name: "Begin" }).click();
  const move = page.getByRole("dialog");
  await shot(page, "swear");
  await dice(6, 1, 2);
  await move.getByRole("button", { name: /^Roll/ }).click();
  await expect(move.getByRole("heading", { name: "Strong hit" })).toBeVisible();
  await move.getByRole("button", { name: "Done" }).click();
  const vow = vows.getByRole("article", { name: "Bring the ferry bell home" });
  await expect(vow.getByRole("img", { name: "0 of 10 boxes" })).toBeVisible();
  const momentum = page.getByRole("region", { name: "Tracks" });
  await expect(momentum.getByText("4", { exact: true })).toBeVisible();

  // A move: how it's done, a weak hit, and its cost.
  await page.getByRole("button", { name: "Face danger" }).click();
  await shot(page, "move");
  await dice(4, 6, 9);
  await move.getByRole("button", { name: /^With force/ }).click();
  await expect(move.getByRole("heading", { name: "Weak hit" })).toBeVisible();
  await move.getByRole("button", { name: /supply/ }).click();
  await shot(page, "move-rolled");
  await move.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("group", { name: "Supply: 4 of 5 left" })).toBeVisible();
  // The result was read in the move: nothing opens over the sheet.
  await expect(page.getByRole("region", { name: "Dice tray" })).toHaveCount(0);

  // A fight, won.
  const fights = page.getByRole("region", { name: "Fights" });
  await fights.getByRole("button", { name: /^New/ }).click();
  await fights.getByRole("textbox", { name: "Fight" }).fill("A sellsword");
  await fights.getByRole("button", { name: "Begin" }).click();
  await dice(6, 1, 2);
  await move.getByRole("button", { name: /^Face to face/ }).click();
  await move.getByRole("button", { name: "Done" }).click();
  const fight = fights.getByRole("article", { name: "A sellsword" });
  await expect(fight.getByRole("button", { name: "You're in control" })).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await dice(6, 1, 2);
    await fight.getByRole("button", { name: "Attack" }).click();
    await move.getByRole("listitem").getByRole("button").first().click();
    if (i === 0) await shot(page, "attack");
    await move.getByRole("button", { name: "Done" }).click();
  }
  await shot(page, "sheet");
  await dice(4, 3);
  await fight.getByRole("button", { name: "Finish it" }).click();
  await move.getByRole("button", { name: /^Roll/ }).click();
  await shot(page, "won");
  await move.getByRole("button", { name: "Done" }).click();
  await expect(fight).toHaveCount(0);

  // Progress on the vow, and everything can be taken back.
  await vow.getByRole("button", { name: "A step closer" }).click();
  await move.getByRole("button", { name: "Do it" }).click();
  await expect(vow.getByRole("img", { name: "2 of 10 boxes" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).first().click();
  await expect(vow.getByRole("img", { name: "0 of 10 boxes" })).toBeVisible();
});
