// The first screen's three starting points, a campaign to look around in, and inviting players to one: the GM's link and QR code,
// and what opening that link does on a player's device.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const CONFIG = 'const firebaseConfig = { apiKey: "not-a-real-key", projectId: "test-project" };';

/** An empty Firebase project that takes everything it's given; a stranger to its campaigns can't read them. */
const project = (context: BrowserContext, stranger = false) =>
  context.route(
    (url) => url.hostname.endsWith(".googleapis.com"),
    (route) => {
      const url = decodeURIComponent(route.request().url());
      if (url.includes("accounts:signUp")) return route.fulfill({ json: { localId: "me", idToken: "t", refreshToken: "r", expiresIn: "3600" } });
      if (url.endsWith(":runQuery")) return route.fulfill({ json: [{ readTime: "x" }] });
      if (url.endsWith(":commit")) return route.fulfill({ json: {} });
      if (stranger && /\/campaigns\/[^/]+$/.test(url.split("?")[0])) return route.fulfill({ status: 403, json: { error: { status: "PERMISSION_DENIED" } } });
      return route.fulfill({ status: 404, json: { error: { status: "NOT_FOUND" } } });
    },
  );

/** Nothing on the page is wider than the screen. */
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

for (const [device, viewport] of [
  ["computer", { width: 1280, height: 800 }],
  ["phone", { width: 360, height: 740 }],
] as const)
  test.describe(device, () => {
    test.use({ viewport, reducedMotion: "reduce" });
    test.beforeEach(async ({ page, context }) => {
      await project(context);
      await context.addInitScript(() => {
        localStorage.setItem("weaver.webNoticeSeen", "1");
        localStorage.setItem("weaver.installHint", "dismissed");
        Object.defineProperty(navigator, "clipboard", { value: { writeText: async (s: string) => void Object.assign(window, { copied: s }) } });
      });
      await page.goto("./");
    });

    test("the first screen leads GMs, players and the curious to where they start", async ({ page }) => {
      const ways = page.getByRole("list", { name: "Other ways to start" });
      await expect(ways.getByRole("button")).toHaveCount(2);
      await page.screenshot({ path: `e2e-screenshots/first-screen-${device}.png` });
      await fits(page);
      await ways.getByRole("button", { name: /I'm running a game/ }).click();
      await expect(page.getByRole("dialog", { name: "New campaign" })).toBeVisible();
      await page.keyboard.press("Escape");
      await page.goto("./");
      await ways.getByRole("button", { name: /I'm joining a game/ }).click();
      const dialog = page.getByRole("dialog", { name: "Join with a link" });
      await dialog.getByLabel("Link").fill("https://example.com/");
      await expect(dialog.getByRole("alert")).toContainText("isn't an invitation");
      await expect(dialog.getByRole("button", { name: "Ask to join" })).toBeDisabled();
    });

    test("each thing the first screen names opens where it's at work", async ({ page }) => {
      const look = async (name: string) => {
        await page.goto("./");
        await page.getByRole("link", { name }).click();
      };
      await look("villains who scheme");
      await expect(page.getByRole("region", { name: "Schemes" }).getByText("Wake what sleeps below")).toBeVisible();
      await look("rumours");
      await expect(page.getByRole("list", { name: "Not told yet" }).getByRole("listitem")).toHaveCount(3);
      await look("foes with tactics");
      await expect(page.getByRole("dialog").getByRole("list", { name: "Tactics of Cultist" })).toBeVisible();
      await look("secrets for one");
      await expect(page.getByRole("textbox", { name: "Name", exact: true }).first()).toHaveValue("The girl on the pier");
      await look("game systems");
      await expect(page.getByRole("dialog", { name: "New ruleset" })).toBeVisible();
      // One sample campaign, however many ways in.
      await page.goto("./");
      await page.getByRole("link", { name: "Heroes" }).click();
      await page.getByRole("button", { name: "All campaigns" }).click();
      await expect(page.getByText("The Drowned Bell")).toHaveCount(1);
    });

    test("a player opens the GM's link and asks to join", async ({ page, browser, baseURL }) => {
      await page.getByRole("link", { name: "Heroes" }).click();
      await page.getByRole("navigation", { name: "Campaign sections" }).getByRole("button", { name: "Overview" }).click();
      await expect(page.getByRole("textbox", { name: "Campaign name" })).toHaveValue("The Drowned Bell");
      await page.screenshot({ path: `e2e-screenshots/sample-campaign-${device}.png` });
      await fits(page);
      // Not connected yet: nothing to invite to.
      await expect(page.getByRole("button", { name: "Invite players" })).toHaveCount(0);

      await page.getByRole("button", { name: "Connect the party" }).click();
      await page
        .getByRole("button", { name: /Start the step-by-step guide/ })
        .first()
        .click();
      const box = page.getByLabel("Firebase settings");
      for (let i = 0; i < 10 && !(await box.isVisible()); i++) await page.getByRole("button", { name: "Next" }).click();
      await box.fill(CONFIG);
      await page.getByRole("button", { name: "Connect", exact: true }).click();
      await page.getByRole("button", { name: "Invite players" }).first().click();
      const invite = page.getByRole("dialog", { name: "Invite players" });
      await expect(invite.getByRole("img", { name: "QR code of the link" })).toBeVisible();
      await page.screenshot({ path: `e2e-screenshots/invite-${device}.png` });
      await invite.getByRole("button", { name: "Copy the link" }).click();
      const link = await page.evaluate(() => (window as unknown as { copied: string }).copied);
      expect(link).toContain(`${baseURL}#join=`);

      const theirs = await browser.newContext({ viewport, reducedMotion: "reduce" });
      try {
        await project(theirs, true);
        const player = await theirs.newPage();
        await player.goto(link);
        const dialog = player.getByRole("dialog", { name: "Join The Drowned Bell" });
        await expect(dialog).toBeVisible();
        // The key doesn't stay in the address.
        expect(player.url()).not.toContain("join");
        await player.screenshot({ path: `e2e-screenshots/join-${device}.png` });
        await dialog.getByLabel("Your name").fill("Robin");
        await dialog.getByRole("button", { name: "Ask to join" }).click();
        await expect(player.getByRole("heading", { name: "The Drowned Bell" })).toBeVisible();
        await expect(player.getByText("Waiting for your GM to approve this device.")).toContainText("wait before making a character");
        await player.screenshot({ path: `e2e-screenshots/joined-${device}.png` });
        // The same link again only opens the campaign.
        await player.goto(link);
        await expect(player.getByText("You're already in this campaign.")).toBeVisible();
      } finally {
        await theirs.close();
      }
    });
  });
