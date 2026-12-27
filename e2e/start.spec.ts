// Weaver starts with only what's needed: your language, not the others, and the other screens after the start.
import { expect, test } from "@playwright/test";
import { characterList } from "./menus";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
});

test("only the language in use is fetched, and switching fetches the new one", async ({ page }) => {
  const catalogs: string[] = [];
  page.on("request", (r) => {
    const m = /assets\/(pt|es)-/.exec(r.url());
    if (m) catalogs.push(m[1]);
  });
  await page.goto("./");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Settings/ })
    .click();
  await page
    .getByRole("main")
    .getByRole("button", { name: /^Language/ })
    .click();
  await page.getByRole("radio", { name: /English/ }).waitFor();
  expect(catalogs).toEqual([]);
  await page.getByRole("radio", { name: /Português/ }).click();
  await expect(page.getByRole("navigation", { name: "Principal" })).toBeVisible();
  expect(catalogs).toEqual(["pt"]);
  // The next start is in Portuguese from the first text on.
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Principal" })).toBeVisible();
});

test("other screens are fetched after the start, so they open without a connection", async ({ page, context }) => {
  const fetched = Promise.all(["CampaignsView", "PacksView", "Workshop", "SettingsView", "HelpView"].map((s) => page.waitForResponse((r) => r.url().includes(`/${s}-`))));
  await page.goto("./");
  await fetched;
  await context.setOffline(true);
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Workshop/ })
    .click();
  await expect(page.getByRole("heading", { name: "Workshop" }).first()).toBeVisible();
});

test("a screen that can't be fetched says so, and the rest of Weaver keeps working", async ({ page }) => {
  await page.route(/assets\/PacksView-/, (r) => r.abort());
  await page.goto("./");
  const main = page.getByRole("navigation", { name: "Main" });
  await main.getByRole("button", { name: /^Packs/ }).click();
  await expect(page.getByText("This screen couldn't be loaded")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reload" })).toBeVisible();
  await main.getByRole("button", { name: /^Help/ }).click();
  await expect(page.getByText("This screen couldn't be loaded")).toHaveCount(0);
});

test("Weaver opens with the character used last, whichever was made first", async ({ page }) => {
  await page.goto("./");
  // On computers the list of characters opens from the arrow beside "Characters".
  const rail = page.getByRole("dialog", { name: "Your characters" });
  const list = () => characterList(page);
  const name = page.getByRole("textbox", { name: "Character name" });
  for (const hero of ["Ada", "Bryn"]) {
    await list();
    await rail.getByRole("button", { name: "New character" }).click();
    await expect(name).toHaveValue("New hero");
    await name.fill(hero);
    await list();
    await expect(rail.getByRole("button", { name: new RegExp(hero) })).toBeVisible();
    await page.keyboard.press("Escape");
  }
  // Both ways round, so that neither the order they're kept in nor the last edit decides it.
  for (const [hero, other] of [
    ["Ada", "Bryn"],
    ["Bryn", "Ada"],
  ]) {
    await list();
    await rail.getByRole("button", { name: /^Show 1 more/ }).click();
    await rail.getByRole("button", { name: new RegExp(hero) }).click();
    await expect(name).toHaveValue(hero);
    await page.reload();
    await expect(name).toHaveValue(hero);
    await list();
    await expect(rail.getByRole("button", { name: new RegExp(hero) })).toBeVisible();
    await expect(rail.getByRole("button", { name: new RegExp(other) })).toHaveCount(0);
    await page.keyboard.press("Escape");
  }
});
