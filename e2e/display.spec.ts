// Display mode: the GM opens a window for the TV at the table, and it follows what the GM does.
import { expect, test } from "@playwright/test";

const nav = (page: import("@playwright/test").Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });

test.use({ viewport: { width: 1280, height: 800 } });

test("the table display follows the GM: the campaign's name, then whose turn it is", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await nav(page, "Campaigns").click();
  await page.getByRole("button", { name: "New campaign" }).first().click();
  await page.getByRole("dialog").getByRole("textbox").first().fill("Table night");
  await page.getByRole("button", { name: "Create" }).click();

  await page.getByRole("button", { name: "Display for the table" }).click();
  const [tv] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Open the display" }).click()]);
  await tv.setViewportSize({ width: 1920, height: 1080 });
  await expect(tv.getByRole("heading", { name: "Table night" })).toBeVisible();
  // Players' view only: none of the GM's tools.
  await expect(tv.getByRole("button", { name: "Share with players" })).toHaveCount(0);

  // The GM starts a fight: the TV shows the round and who's acting, without being touched.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Combat$/ }).click();
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("Goblin Warrior");
  await page
    .getByRole("button", { name: /to the fight$/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Start the fight" }).click();
  await expect(tv.getByText("Round 1")).toBeVisible();
  await expect(tv.getByText(/Goblin Warrior/).first()).toBeVisible();
  await tv.screenshot({ path: "e2e-screenshots/display-fight.png" });
});

test("a map on the table display: every button in its corner can be pressed", async ({ page }) => {
  const at = "2026-01-01T00:00:00.000Z";
  const image = `data:image/png;base64,${(await page.screenshot()).toString("base64")}`;
  const campaign = {
    id: "c1",
    name: "Table night",
    role: "dm",
    ruleset: "5e-2024",
    createdAt: at,
    updatedAt: at,
    lore: { types: [{ id: "place", name: "Place" }], entries: [{ id: "coast", typeId: "place", name: "The coast", image, reveal: { mode: "everyone" } }] },
    showing: { entryId: "coast", since: at },
  };
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await nav(page, "Campaigns").click();
  await page
    .locator('main input[type="file"][multiple]')
    .first()
    .setInputFiles({ name: "c.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "weaver.campaign", version: 1, campaign })) });
  await expect(page.getByRole("heading", { name: "Table night" })).toBeVisible();

  await page.goto("./?display=c1");
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1280, height: 800 },
    { width: 360, height: 740 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole("button", { name: "Full screen" })).toHaveCount(1);
    // A trial click fails when something else is on top of the button.
    for (const name of ["Side panel", "Full screen", "Close"]) await page.getByRole("button", { name, exact: true }).click({ trial: true });
    await page.getByRole("combobox", { name: "Map", exact: true }).click({ trial: true });
    await page.getByRole("combobox", { name: "Find on this map…" }).click({ trial: true });
    const corner = (await page.getByRole("button", { name: "Side panel" }).boundingBox())!;
    const find = (await page.getByRole("combobox", { name: "Find on this map…" }).boundingBox())!;
    expect(find.x + find.width <= corner.x || find.y >= corner.y + corner.height, "the two bars are apart").toBe(true);
    await page.screenshot({ path: `e2e-screenshots/display-map-${viewport.width}.png` });
  }
});
