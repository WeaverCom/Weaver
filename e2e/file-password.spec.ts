// Files saved to pass on: with or without a password, on a computer and on a phone.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "lantern copper wolf meadow";
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 768;

async function sidebar(page: Page) {
  if (isPhone(page)) await page.getByRole("button", { name: "Open menu" }).click();
}

/** Presses "Export all", answers the question, and gives back the file's name and text. */
async function exportAll(page: Page, password?: string) {
  await sidebar(page);
  await page.getByRole("button", { name: /^Export all/ }).click();
  const dialog = page.getByRole("dialog", { name: "Save this file with a password?" });
  await expect(dialog).toBeVisible();
  if (password) {
    await dialog.getByText("With a password", { exact: true }).click();
    const save = dialog.getByRole("button", { name: "Save file" });
    await dialog.getByLabel("Password for this file").fill("dragon");
    await expect(dialog.getByText(/easy to guess/)).toBeVisible();
    await expect(save).toBeDisabled();
    await dialog.getByLabel("Password for this file").fill(password);
    await expect(save).toBeEnabled();
    await page.screenshot({ path: `e2e-screenshots/file-password-save-${isPhone(page) ? "phone" : "pc"}.png` });
    const box = await dialog.boundingBox();
    expect(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= (page.viewportSize()?.width ?? 0) && box.y + box.height <= (page.viewportSize()?.height ?? 0)).toBe(true);
  }
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Save file" }).click();
  const file = await download;
  await expect(dialog).toHaveCount(0);
  return { name: file.suggestedFilename(), text: readFileSync(await file.path(), "utf8") };
}

for (const [device, use] of [
  ["computer", {}],
  ["phone", { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }],
] as const)
  test.describe(device, () => {
    test.use({ ...use, reducedMotion: "reduce" });

    test("a character file is saved plain or with a password, and opens with it", async ({ page }) => {
      await page.goto("./");
      await page.getByRole("button", { name: "New character" }).last().click();
      await expect(page.getByRole("tab", { name: /Build/ })).toBeVisible();

      const plain = await exportAll(page);
      expect(JSON.parse(plain.text).format).toBe("weaver.characters");

      await page.reload();
      const locked = await exportAll(page, PASSWORD);
      expect(JSON.parse(locked.text).format).toBe("weaver-sealed-file");
      expect(locked.text).not.toContain("New hero");

      await page.reload();
      await page
        .locator('input[type="file"]')
        .first()
        .setInputFiles({ name: locked.name, mimeType: "application/json", buffer: Buffer.from(locked.text) });
      const open = page.getByRole("dialog", { name: "This file has a password" });
      await open.getByLabel("Password").fill("wrong password");
      await open.getByRole("button", { name: "Open file" }).click();
      await expect(open.getByText("That password isn't right.")).toBeVisible();
      await page.screenshot({ path: `e2e-screenshots/file-password-open-${device}.png` });
      await open.getByLabel("Password").fill(PASSWORD);
      await open.getByRole("button", { name: "Open file" }).click();
      await expect(open).toHaveCount(0);
      // The usual import review, as for a plain file.
      await expect(page.getByText("New hero").last()).toBeVisible();
      await expect(page.getByText(/already/i).first()).toBeVisible();
    });
  });

test("several files with passwords ask one after the other, and cancelling skips that file", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "New character" }).last().click();
  await expect(page.getByRole("tab", { name: /Build/ })).toBeVisible();
  const { text } = await exportAll(page, PASSWORD);
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Campaigns/ })
    .click();
  // Not campaign files: each one opened says so, which shows it was read.
  await page
    .locator('input[type="file"][multiple]')
    .first()
    .setInputFiles(["one.json", "two.json", "three.json"].map((name) => ({ name, mimeType: "application/json", buffer: Buffer.from(text) })));
  const open = page.getByRole("dialog", { name: "This file has a password" });
  await expect(open.getByText("one.json")).toBeVisible();
  await open.getByLabel("Password").fill(PASSWORD);
  await open.getByRole("button", { name: "Open file" }).click();
  await expect(open.getByText("two.json")).toBeVisible();
  await expect(open.getByLabel("Password")).toHaveValue("");
  await open.getByRole("button", { name: "Cancel" }).click();
  await expect(open.getByText("three.json")).toBeVisible();
  await open.getByLabel("Password").fill(PASSWORD);
  await open.getByRole("button", { name: "Open file" }).click();
  await expect(open).toHaveCount(0);
  await expect(page.getByText(/^one\.json:/)).toBeVisible();
  await expect(page.getByText(/^three\.json:/)).toBeVisible();
  await expect(page.getByText(/^two\.json:/)).toHaveCount(0);
});
