// Connecting a Firebase project that someone else already set up: Weaver asks first, and never takes their campaign.
import { expect, test, type Page } from "@playwright/test";

test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

const CONFIG = 'const firebaseConfig = { apiKey: "not-a-real-key", projectId: "test-project" };';
const denied = { status: 403, json: { error: { status: "PERMISSION_DENIED", message: "Missing or insufficient permissions." } } };

/** A project "someone" set up, and whose campaigns are all theirs. Returns what was written to it. */
async function takenProject(page: Page) {
  const writes: string[] = [];
  await page.route(
    (url) => url.hostname.endsWith(".googleapis.com"),
    async (route) => {
      const url = decodeURIComponent(route.request().url());
      if (url.includes("accounts:signUp")) return route.fulfill({ json: { localId: "me", idToken: "t", refreshToken: "r", expiresIn: "3600" } });
      if (url.endsWith("/weaver/owner")) return route.fulfill({ json: { name: "weaver/owner", fields: { owner: { stringValue: "someone" } } } });
      if (url.includes("/members/")) return route.fulfill({ status: 404, json: { error: { status: "NOT_FOUND" } } });
      if (url.endsWith(":runQuery")) return route.fulfill({ json: [{ readTime: "x" }] });
      if (url.endsWith(":commit")) {
        const body = route.request().postData() ?? "";
        if (body.includes("/campaigns/")) return route.fulfill(denied);
        writes.push(body);
        return route.fulfill({ json: {} });
      }
      return route.fulfill(denied);
    },
  );
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  return writes;
}
const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });

/** Through the guide to its last task: pasting the settings. */
async function paste(page: Page) {
  await page
    .getByRole("button", { name: /Start the step-by-step guide/ })
    .first()
    .click();
  const box = page.getByLabel("Firebase settings");
  for (let i = 0; i < 10 && !(await box.isVisible()); i++) await page.getByRole("button", { name: "Next" }).click();
  await box.fill(CONFIG);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
}

test("syncing devices through someone else's project asks first", async ({ page }) => {
  const writes = await takenProject(page);
  await nav(page, "Settings").click();
  await page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: /Sync/ }).click();
  await paste(page);
  const question = page.getByRole("alertdialog", { name: "This Firebase is already connected" });
  await expect(question).toBeVisible();
  await page.screenshot({ path: "e2e-screenshots/firebase-taken.png" });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.screenshot({ path: "e2e-screenshots/firebase-taken-phone.png" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("Firebase settings")).toBeVisible();
  expect(writes).toEqual([]);

  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await question.getByRole("button", { name: "Connect anyway" }).click();
  await expect(page.getByText("Connected. Your devices now stay in sync.")).toBeVisible();
  expect(writes[0]).toContain("/weaver/owner");
});

test("a campaign someone else connected isn't taken over", async ({ page }) => {
  const writes = await takenProject(page);
  await nav(page, "Campaigns").click();
  await page
    .getByRole("button", { name: /New campaign/ })
    .first()
    .click();
  const create = page.getByRole("dialog").getByRole("button", { name: /Create/ });
  if (await create.isVisible().catch(() => false)) await create.click();
  await page.getByRole("navigation", { name: "Campaign sections" }).getByRole("button", { name: "Connection", exact: true }).click();
  await paste(page);
  await page.getByRole("alertdialog").getByRole("button", { name: "Connect anyway" }).click();
  await expect(page.getByText(/Someone else already connected this campaign/)).toBeVisible();
  expect(writes).toEqual([]);
});
