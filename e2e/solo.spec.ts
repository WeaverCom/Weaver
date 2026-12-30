// Playing without a GM: a hero, a scene, the oracle, a villain whose plan goes on, and foes that roll their own turns.
import { expect, test, type Page } from "@playwright/test";
import { campaignSection, characterList } from "./menus";

test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });
const PHONE = { width: 360, height: 740 };
const PC = { width: 1280, height: 800 };
async function shot(page: Page, name: string) {
  await page.screenshot({ path: `e2e-screenshots/solo-${name}.png` });
  await page.setViewportSize(PHONE);
  // Colours fade from one look to the other.
  await page.waitForTimeout(400);
  await page.screenshot({ path: `e2e-screenshots/solo-${name}-phone.png` });
  await page.setViewportSize(PC);
}

test("a hero alone: the oracle answers, the story writes itself and foes act on their own", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("/");
  await nav(page, "Campaigns").click();
  await expect(page.getByRole("button", { name: "Play without a GM" })).toBeVisible();
  await shot(page, "ways-in");
  await page.getByRole("button", { name: "Play without a GM" }).click();
  const dialog = page.getByRole("dialog", { name: "New campaign" });
  await expect(dialog.getByRole("button", { name: /Nobody/ })).toHaveAttribute("aria-pressed", "true");
  await shot(page, "new");
  await dialog.getByRole("radio", { name: /The Drowned Bell/ }).check();
  await dialog.getByRole("button", { name: "Start", exact: true }).click();

  // It opens on the story: the adventure's first scene is the one being played.
  const scene = page.getByRole("region", { name: "The scene" });
  await expect(scene.getByRole("button", { name: "The scene is over" })).toBeVisible();
  const log = page.getByRole("region", { name: "The story" });
  await page.getByRole("textbox", { name: /Ask the oracle/ }).fill("Is the bell still ringing?");
  await page.getByRole("button", { name: "Likely", exact: true }).click();
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(log.getByText("Is the bell still ringing?")).toBeVisible();
  await page.getByRole("button", { name: "Someone", exact: true }).click();
  await page.getByRole("button", { name: "A villain" }).click();
  const villains = page.getByRole("region", { name: "Villains" });
  await expect(villains.getByRole("img", { name: "1 of 5 steps done" })).toBeVisible();
  await log.getByRole("textbox", { name: "Write what happens" }).fill("We follow the sound.");
  await log.getByRole("button", { name: "Add" }).click();
  await expect(log.getByText("We follow the sound.")).toBeVisible();
  await shot(page, "story");
  await villains.getByRole("button", { name: "We got in the way" }).click();
  await expect(villains).toHaveCount(0);

  // A ready hero's own sheet is a tap away, and so is the way back.
  await page.getByRole("region", { name: "Your heroes" }).getByRole("button", { name: "Pip Underbridge" }).click();
  await expect(page.getByRole("button", { name: "Back to The Drowned Bell" })).toBeVisible();
  await shot(page, "hero");
  await page.getByRole("button", { name: "Back to The Drowned Bell" }).click();

  // A fight that fits the party, and a foe that rolls its own turn.
  await page.getByRole("button", { name: "A fight" }).click();
  await shot(page, "fight");
  await page.getByRole("button", { name: "Moderate" }).click();
  await page.getByRole("button", { name: "Fight them" }).click();
  await page.getByRole("button", { name: "Roll initiative" }).click();
  await page.getByRole("button", { name: "Battle map" }).click();
  await page.getByRole("button", { name: "On an empty grid" }).click();
  await page.getByRole("button", { name: "Leave full screen" }).first().click();
  await page.getByRole("button", { name: "Start the fight" }).click();
  const roll = page.getByRole("button", { name: "Roll its turn" });
  for (let i = 0; i < 5 && !(await roll.isVisible()); i++) await page.getByRole("button", { name: "Next turn" }).click();
  await roll.click();
  const turn = page.getByRole("group", { name: /^What .* does$/ });
  await expect(turn).toBeVisible();
  await shot(page, "foe");
  await turn.getByRole("button", { name: "Again" }).click();
  await turn.getByRole("button", { name: /^(Deal|It misses|Move it|Roll the saves)/ }).click();
  await expect(turn).toHaveCount(0);
});

test("your own hero takes the damage in the fight, without leaving it", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("/");
  const menu = await characterList(page);
  await menu.locator('input[type="file"]').setInputFiles("src/core/fixtures/formats/latest-characters.json");
  await page.getByRole("button", { name: "Import characters" }).click();
  await nav(page, "Campaigns").click();
  await page.getByRole("button", { name: "Play without a GM" }).click();
  await page.getByRole("dialog", { name: "New campaign" }).getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("button", { name: "Make a hero" })).toBeVisible();
  await shot(page, "empty");
  await page.getByRole("button", { name: "Bring one of yours" }).click();
  await page.getByRole("combobox", { name: "Add one of your characters" }).click();
  await page.getByRole("option", { name: "Aria Vell" }).click();
  await campaignSection(page, "Story");
  await page.getByRole("button", { name: "Draw a scene" }).click();
  await page.getByRole("button", { name: "Another" }).click();
  await shot(page, "draft");
  await page.getByRole("button", { name: "Play this scene" }).click();
  await expect(page.getByRole("button", { name: "The scene is over" })).toBeVisible();

  await campaignSection(page, "Combat");
  await page.getByRole("button", { name: "Add the party" }).click();
  await page.getByRole("button", { name: "Start the fight" }).click();
  const points = page.getByRole("button", { name: /^Hit points of Aria Vell/ });
  const before = Number((await points.getAttribute("aria-label"))!.match(/: (\d+) of/)![1]);
  await points.click();
  await page.getByRole("spinbutton", { name: "Amount" }).fill("2");
  await page.getByRole("button", { name: "Damage", exact: true }).click();
  const hers = page.getByRole("region", { name: "Aria Vell" });
  await expect(hers).toBeVisible();
  await shot(page, "take");
  await hers.getByRole("button", { name: "Take" }).click();
  await expect(hers).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Hit points of Aria Vell: ${before - 2} of` })).toBeVisible();
});
