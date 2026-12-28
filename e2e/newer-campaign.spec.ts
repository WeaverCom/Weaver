// A synced campaign that a newer Weaver saved: it's on the Campaigns page, with why it doesn't open.
import { expect, test, type Page } from "@playwright/test";

test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });

test("a campaign from a newer Weaver is listed, not opened", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Safari can't open a shared folder");
  await page.addInitScript(() => {
    localStorage.setItem("weaver.webNoticeSeen", "1");
    // The browser's own private folder stands in for the one a person picks.
    Object.assign(window, { showDirectoryPicker: () => navigator.storage.getDirectory() });
    Object.assign(FileSystemHandle.prototype, { queryPermission: async () => "granted", requestPermission: async () => "granted" });
  });
  await page.goto("./");
  const saved = JSON.stringify({ v: 999, id: "future", name: "The Sunken Road", role: "dm", updatedAt: "2026-12-01T00:00:00.000Z" });
  await page.evaluate(async (text) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("campaigns", { create: true });
    const file = await (await dir.getFileHandle("future.json", { create: true })).createWritable();
    await file.write(text);
    await file.close();
  }, saved);
  await nav(page, "Settings").click();
  await page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: /Sync/ }).click();
  await page.getByRole("button", { name: /Choose the folder/ }).click();
  await expect(page.getByText("Sync folder connected.")).toBeVisible();

  await nav(page, "Campaigns").click();
  const card = page.getByRole("main").getByRole("listitem").filter({ hasText: "The Sunken Road" });
  await expect(card).toContainText("Update Weaver to open it.");
  await expect(card.getByRole("button")).toHaveCount(0);
  await page.screenshot({ path: "e2e-screenshots/newer-campaign.png" });
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(card).toBeVisible();
  await page.screenshot({ path: "e2e-screenshots/newer-campaign-phone.png" });
  // Left as it was.
  const kept = await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("campaigns");
    return (await (await dir.getFileHandle("future.json")).getFile()).text();
  });
  expect(kept).toBe(saved);
});
