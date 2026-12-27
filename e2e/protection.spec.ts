import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Every value stored in one of Weaver's IndexedDB stores, as JSON text. */
async function stored(page: Page, db: string): Promise<string[]> {
  return page.evaluate(
    (name) =>
      new Promise<string[]>((done, fail) => {
        const open = indexedDB.open(name);
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("kv", "readonly");
          const all = tx.objectStore("kv").getAll();
          all.onsuccess = () => done(all.result.map((v) => JSON.stringify(v)));
          all.onerror = () => fail(all.error);
        };
      }),
    db,
  );
}

async function protect(page: Page, password: string): Promise<string> {
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Settings/ })
    .click();
  await page
    .getByRole("button", { name: "Password", exact: true })
    .or(page.getByRole("tab", { name: "Password" }))
    .first()
    .click();
  await page.getByRole("button", { name: "Protect with a password" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByLabel(/^New password/).fill(password);
  await page.getByLabel("Type it again").fill(password);
  await page.getByRole("button", { name: "Continue" }).click();
  const code = await page.getByLabel(/^Recovery code/).inputValue();
  await page.getByLabel("I've kept the code somewhere safe, away from this device.").check();
  await page.getByRole("button", { name: "Protect", exact: true }).click();
  await expect(page.getByText("Weaver is protected with your password.")).toBeVisible();
  return code;
}

test("a password seals what's stored, locks on reload and opens only with the password", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "New character" }).last().click();
  await expect(page.getByRole("tab", { name: /Build/ })).toBeVisible();
  expect((await stored(page, "weaver-characters")).join()).toContain("New hero");

  await protect(page, "lantern copper wolf meadow");
  const sealed = await stored(page, "weaver-characters");
  expect(sealed.length).toBe(1);
  expect(sealed.join()).not.toContain("New hero");
  expect(sealed.join()).toContain('"weaver":"locked"');
  expect((await stored(page, "weaver-identity")).join()).not.toContain("secretKey");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Weaver is locked" })).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill("wrong password");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByText("That password isn't right.")).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill("lantern copper wolf meadow");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("heading", { name: "Weaver is locked" })).toHaveCount(0);
  await expect(page.getByText("New hero").first()).toBeVisible();

  // Turning it off stores everything as it was.
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Settings/ })
    .click();
  await page
    .getByRole("button", { name: "Password", exact: true })
    .or(page.getByRole("tab", { name: "Password" }))
    .first()
    .click();
  await page.getByRole("button", { name: "Turn off" }).click();
  await page.getByLabel("Current password").fill("lantern copper wolf meadow");
  await page.getByRole("button", { name: "Turn off" }).last().click();
  await expect(page.getByText("Password protection is off.")).toBeVisible();
  expect((await stored(page, "weaver-characters")).join()).toContain("New hero");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Weaver is locked" })).toHaveCount(0);
});

test("the recovery code opens Weaver when the password is forgotten, and asks for a new one", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "New character" }).last().click();
  const code = await protect(page, "lantern copper wolf meadow");
  expect(code).toMatch(/^([A-Z0-9]{5}-){4}[A-Z0-9]{5}$/);
  await page.reload();
  // At rest: the wait for the stitches' entrance would only slow this down.
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [device, size] of Object.entries({ computer: { width: 1280, height: 800 }, laptop: { width: 1024, height: 640 }, phone: { width: 360, height: 740 } })) {
    await page.setViewportSize(size);
    await page.screenshot({ path: `e2e-screenshots/lock-${device}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), device).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: /Forgot your password/ }).click();
  await page.getByLabel(/^Recovery code/).fill(code.toLowerCase());
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  await page.getByLabel(/^New password/).fill("harbor velvet pencil thunder");
  await page.getByLabel("Type it again").fill("harbor velvet pencil thunder");
  await page.getByRole("button", { name: "Set new password" }).click();
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toHaveCount(0);
  await page.reload();
  await page.getByLabel("Password", { exact: true }).fill("harbor velvet pencil thunder");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByText("New hero").first()).toBeVisible();
});
