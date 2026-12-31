// A fight on the map with a player at the table: they move their own token, lay down an area and hit, and the GM accepts.
import { expect, test, type Locator, type Page } from "@playwright/test";

test.skip(({ browserName }) => browserName !== "chromium");
test.use({
  reducedMotion: "reduce",
  viewport: { width: 1280, height: 800 },
  permissions: ["clipboard-read", "clipboard-write"],
  launchOptions: { executablePath: process.env.WEAVER_CHROMIUM || undefined, args: ["--disable-features=WebRtcHideLocalIpsWithMdns", "--webrtc-ip-handling-policy=default"] },
});

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
const middle = async (x: Locator) => {
  const b = (await x.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e-screenshots/battle-${name}.png` });
/** Drags something by this many pixels, with a stop on the way to look. */
async function drag(page: Page, what: Locator, dx: number, dy: number, onTheWay?: () => Promise<unknown>) {
  const from = await middle(what);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 4 });
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
  await onTheWay?.();
  await page.mouse.up();
}

test("a player moves, lays down an area and hits on the battle map, and the GM accepts", async ({ page, browser }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("/");
  await nav(page, "Campaigns").click();
  await page.getByRole("button", { name: "Look around a sample" }).click();
  await page.getByRole("button", { name: "Open tonight's table" }).click();
  const table = page.getByRole("dialog", { name: "Tonight's table" });
  await table.getByRole("button", { name: "Go on without a camera" }).click();
  await table.getByRole("button", { name: "Copy as a link" }).click();
  const link = await clipboard(page);
  const phone = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 360, height: 740 }, permissions: ["clipboard-read", "clipboard-write"] });
  const ana = await phone.newPage();
  await ana.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await ana.goto(link.replace(/^[^#]*/, "http://localhost:4173/"));
  await ana.getByRole("textbox", { name: "Your name" }).fill("Ana");
  await ana.getByRole("button", { name: "Sit down" }).click();
  await ana.getByRole("button", { name: /copy the code/ }).click();
  await table.getByRole("textbox", { name: "The player's code" }).fill(await clipboard(ana));
  await table.getByRole("button", { name: "Let in" }).click();
  // The party's wizard, with areas among the spells.
  await ana.getByRole("button", { name: "Play Corvin Ash" }).click();
  await expect(ana.getByText("You're Corvin Ash now.")).toBeVisible();
  await table.getByRole("button", { name: "Back to the campaign" }).click();

  // The GM starts the scene's fight, on a plain map made on the spot.
  await page.getByRole("region", { name: "The story" }).getByRole("button", { name: "Play this scene" }).click();
  const scenes = page.getByRole("list", { name: "Scenes" });
  await scenes.getByRole("button", { name: /An hour of low tide/ }).click();
  await scenes.getByRole("button", { name: "The Choir at low tide" }).click();
  await page.getByRole("button", { name: "Battle map" }).click();
  await shot(page, "where");
  await page.getByRole("button", { name: "On an empty grid" }).click();
  const gmToken = (name: string) => page.locator(`button.rounded-full[title="${name}"]`);
  await expect(gmToken("Corvin Ash")).toBeVisible();
  await page.getByRole("button", { name: "Leave full screen" }).first().click();
  // Corvin goes first.
  await page.getByRole("spinbutton", { name: "Initiative of Corvin Ash" }).fill("30");
  await page.getByRole("button", { name: "Start the fight" }).first().click();
  await page.getByRole("button", { name: "Battle map" }).click();
  await expect(gmToken("Corvin Ash")).toBeVisible();

  await ana
    .getByRole("tab", { name: "Play" })
    .or(ana.getByRole("button", { name: "Play", exact: true }))
    .first()
    .click();
  await expect(ana.getByText("It's your turn!")).toBeVisible();
  await shot(ana, "turn-phone");
  await ana.getByRole("button", { name: "Battle map" }).click();
  const mine = ana.locator(`button.rounded-full[title="Corvin Ash"]`);
  await expect(mine).toBeVisible();
  await expect(ana.getByText("Drag Corvin Ash to move. Tap whoever you hit.")).toBeVisible();
  await shot(ana, "map-phone");

  // Moving: how far while dragging, and the GM's screen follows.
  const before = await middle(gmToken("Corvin Ash"));
  // The ready heroes are built by chance: some are faster than 30 feet.
  await drag(ana, mine, -60, -40, async () => {
    await expect(ana.getByText(/^\d+ of \d+ ft$/)).toBeVisible();
    await shot(ana, "drag-phone");
  });
  await expect.poll(async () => (await middle(gmToken("Corvin Ash"))).x, { timeout: 4000 }).toBeLessThan(before.x - 20);
  // Someone else's token stays where it is.
  const foe = ana.locator(`button.rounded-full[title^="Cultist"]`).first();
  const name = (await foe.getAttribute("aria-label"))!;
  const stood = await middle(gmToken(name));
  await drag(ana, foe, 30, 30);
  expect(await middle(gmToken(name))).toEqual(stood);
  await ana.getByRole("button", { name: "Show the whole map" }).click();

  // An area: whoever stands in it is picked.
  await ana.getByRole("button", { name: "Area", exact: true }).click();
  await shot(ana, "areas-phone");
  await ana.getByRole("combobox", { name: "Shape" }).click();
  await ana.getByRole("option", { name: /Circle/ }).click();
  await ana.getByRole("spinbutton", { name: "Size (ft)" }).fill("10");
  await ana.getByRole("button", { name: "Place" }).click();
  await expect(ana.locator("[data-area=circle]")).toBeVisible();
  await expect(page.locator("[data-area=circle]")).toBeVisible();
  await expect(ana.locator("button[aria-pressed=true][title^=Cultist]").first()).toBeVisible();
  await shot(ana, "area-phone");
  const bar = ana.getByRole("group", { name: "The fight" });
  await bar.getByRole("spinbutton", { name: "Amount" }).fill("6");
  await bar.getByRole("button", { name: "Damage", exact: true }).click();
  await expect(ana.getByText(/^Waiting for your GM: 6 to/)).toBeVisible();

  // The GM takes it, half for the first.
  const waiting = page.getByRole("group", { name: "The fight" }).getByRole("list", { name: "Damage from your players" });
  await expect(waiting).toContainText("Corvin Ash");
  await shot(page, "hits");
  await waiting.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await waiting.getByRole("button", { name: "Accept" }).click();
  await expect(waiting).toHaveCount(0);
  await expect(ana.getByText(/^Waiting for your GM/)).toHaveCount(0);
  await ana.getByRole("button", { name: "Area", exact: true }).click();
  await expect(page.locator("[data-area=circle]")).toHaveCount(0);

  // The GM's turn order moves on: Corvin stays put.
  await page.getByRole("button", { name: "Leave full screen" }).first().click();
  await page.getByRole("button", { name: /Next/ }).first().click();
  await expect(ana.getByText(/is acting\./).last()).toBeVisible();
  await shot(ana, "waiting-phone");
  await page.setViewportSize({ width: 360, height: 740 });
  await shot(page, "tracker-phone");
  await page.getByRole("button", { name: "Battle map" }).click();
  await shot(page, "gm-phone");
  await phone.close();
});
