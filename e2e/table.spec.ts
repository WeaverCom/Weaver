// Tonight's table: a GM and a player on two devices, connected to each other with two codes and nothing in between.
import { closeSync, mkdtempSync, openSync, rmSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, test, type Page } from "@playwright/test";
import { encode } from "uqr";
import { campaignSection } from "./menus";

// Other browsers have no fake camera, and some of them hide the address this machine has.
test.skip(({ browserName }) => browserName !== "chromium");
test.use({
  reducedMotion: "reduce",
  viewport: { width: 1280, height: 800 },
  permissions: ["clipboard-read", "clipboard-write"],
  // Two browsers on one machine, without a network that carries made-up names. Some Chromium builds hide the address too.
  launchOptions: { executablePath: process.env.WEAVER_CHROMIUM || undefined, args: ["--disable-features=WebRtcHideLocalIpsWithMdns", "--webrtc-ip-handling-policy=default"] },
});

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

async function shots(page: Page, name: string, phoneToo = true) {
  await page.screenshot({ path: `e2e-screenshots/tonight-${name}.png` });
  if (!phoneToo) return;
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `e2e-screenshots/tonight-${name}-phone.png` });
  await page.setViewportSize({ width: 1280, height: 800 });
}

test("a player sits at the GM's table, takes a hero, and both screens follow each other", async ({ page, browser }) => {
  // Nothing may leave for the internet: the whole evening works without it.
  const outside: string[] = [];
  const watch = (p: Page) => p.on("request", (r) => !/^(http:\/\/localhost|data:|blob:)/.test(r.url()) && outside.push(r.url()));
  watch(page);
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("/");
  await nav(page, "Campaigns").click();
  await page.getByRole("button", { name: "Look around a sample" }).click();
  await page.getByRole("button", { name: "Open tonight's table" }).click();
  const table = page.getByRole("dialog", { name: "Tonight's table" });
  await shots(page, "ask");
  await table.getByRole("button", { name: "Go on without a camera" }).click();
  await expect(table.getByRole("img", { name: "Your table's code" })).toBeVisible();
  await shots(page, "code");
  await table.getByRole("button", { name: "Copy as a link" }).click();
  const link = await clipboard(page);
  expect(link).toContain("#table=");

  const phone = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 360, height: 740 }, permissions: ["clipboard-read", "clipboard-write"] });
  const ana = await phone.newPage();
  watch(ana);
  await ana.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await ana.goto(link.replace(/^[^#]*/, "http://localhost:4173/"));
  // The code doesn't stay in the address.
  await expect.poll(() => ana.url()).not.toContain("table=");
  const sit = ana.getByRole("dialog", { name: "Sit at a table" });
  await sit.getByRole("textbox", { name: "Your name" }).fill("Ana");
  await ana.screenshot({ path: "e2e-screenshots/tonight-sit-phone.png" });
  await sit.getByRole("button", { name: "Sit down" }).click();
  await expect(ana.getByRole("img", { name: "Your code for the GM" })).toBeVisible();
  await ana.screenshot({ path: "e2e-screenshots/tonight-show-phone.png" });
  await ana.getByRole("button", { name: /copy the code/ }).click();
  const code = await clipboard(ana);

  // Someone else's code, or none at all, lets nobody in.
  await table.getByRole("textbox", { name: "The player's code" }).fill("weaver-seat:AAAA");
  await table.getByRole("button", { name: "Let in" }).click();
  await expect(table.getByText("This code is incomplete")).toBeVisible();
  await table.getByRole("textbox", { name: "The player's code" }).fill(code);
  await table.getByRole("button", { name: "Let in" }).click();
  await expect(page.getByText("Ana is at the table.")).toBeVisible();
  // One code, one device: the next player gets another.
  await table.getByRole("button", { name: "Copy as a link" }).click();
  await expect.poll(() => clipboard(page)).not.toBe(link);
  await shots(page, "guests");

  const who = ana.getByRole("dialog", { name: "Who will you be?" });
  await expect(who.getByRole("list", { name: "Ready heroes" }).getByRole("listitem")).toHaveCount(4);
  await ana.screenshot({ path: "e2e-screenshots/tonight-heroes-phone.png" });
  await who.getByRole("button", { name: "Play Isla Fenn" }).click();
  await expect(ana.getByText("You're Isla Fenn now.")).toBeVisible();
  await expect(page.getByText("Ana plays Isla Fenn.")).toBeVisible();
  await expect(ana.getByRole("button", { name: "You're at the table" })).toBeVisible();

  // A hit on the player's phone shows on the GM's screen, and the GM's fight on the phone, both at once.
  await table.getByRole("button", { name: "Back to the campaign" }).click();
  const isla = page.getByRole("main").getByText("Isla Fenn").first();
  await expect(isla).toBeVisible();
  await ana.screenshot({ path: "e2e-screenshots/tonight-hero-phone.png" });
  await ana
    .getByRole("tab", { name: "Play" })
    .or(ana.getByRole("button", { name: "Play", exact: true }))
    .first()
    .click();
  await ana
    .getByRole("spinbutton", { name: /amount/i })
    .or(ana.getByRole("textbox", { name: /amount/i }))
    .first()
    .fill("5");
  await ana
    .getByRole("button", { name: /^Damage/ })
    .first()
    .click();
  await expect(page.getByRole("main")).toContainText("Took 5 damage", { timeout: 3000 });
  await page.getByRole("region", { name: "The story" }).getByRole("button", { name: "Play this scene" }).click();
  const scenes = page.getByRole("list", { name: "Scenes" });
  await scenes.getByRole("button", { name: /An hour of low tide/ }).click();
  await scenes.getByRole("button", { name: "The Choir at low tide" }).click();
  await page.getByRole("button", { name: "Start the fight" }).first().click();
  await expect(ana.getByText(/Round 1/).first()).toBeVisible({ timeout: 3000 });
  await ana.screenshot({ path: "e2e-screenshots/tonight-fight-phone.png" });

  // The GM closes the table: the player keeps everything.
  await page.getByRole("button", { name: "Tonight's table, 1 player here" }).click();
  await table.getByRole("button", { name: "Close the table" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Close the table" }).click();
  await expect(ana.getByText("The table is closed.", { exact: false })).toBeVisible();
  await expect(ana.getByRole("button", { name: "You're at the table" })).toHaveCount(0);
  expect(outside).toEqual([]);
  await phone.close();
  await campaignSection(page, "Party");
});

/** A film for the fake camera, of one still picture: this code on a wall, or an empty wall. Written over the last one, frame for frame. */
function film(path: string, text: string | undefined, fresh = false) {
  const [w, h, frames] = [640, 480, 5];
  const y = Buffer.alloc(w * h, 200);
  if (text) {
    const { data, size } = encode(text, { ecc: "M", border: 4 });
    const scale = Math.floor(h / size);
    const [left, top] = [Math.floor((w - size * scale) / 2), Math.floor((h - size * scale) / 2)];
    for (let r = 0; r < size * scale; r++) for (let c = 0; c < size * scale; c++) y[(top + r) * w + left + c] = data[Math.floor(r / scale)][Math.floor(c / scale)] ? 20 : 235;
  }
  const frame = Buffer.concat([Buffer.from("FRAME\n"), y, Buffer.alloc((w * h) / 2, 128)]);
  const file = openSync(path, fresh ? "w" : "r+");
  writeSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420jpeg\n`), ...Array<Buffer>(frames).fill(frame)]), 0, undefined, 0);
  closeSync(file);
}

test("the GM's camera reads the player's code, and a player who lost the table comes back", async () => {
  test.setTimeout(90_000);
  const dir = mkdtempSync(join(tmpdir(), "weaver-table-"));
  const wall = join(dir, "camera.y4m");
  film(wall, undefined, true);
  const browser = await chromium.launch({
    executablePath: process.env.WEAVER_CHROMIUM || undefined,
    args: [
      "--disable-features=WebRtcHideLocalIpsWithMdns",
      "--webrtc-ip-handling-policy=default",
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${wall}`,
    ],
  });
  const open = async (width: number, permissions: string[]) => {
    const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width, height: 800 }, permissions, baseURL: "http://localhost:4173/", serviceWorkers: "block" });
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
    await page.goto("/");
    return page;
  };
  try {
    const gm = await open(1280, ["camera", "clipboard-read", "clipboard-write"]);
    await nav(gm, "Campaigns").click();
    await gm.getByRole("button", { name: "Look around a sample" }).click();
    await gm.getByRole("button", { name: "Open tonight's table" }).click();
    const table = gm.getByRole("dialog", { name: "Tonight's table" });
    const ana = await open(360, ["clipboard-read", "clipboard-write"]);
    const sit = async () => {
      await table.getByRole("button", { name: "Copy as a link" }).click();
      const link = await clipboard(gm);
      await ana.evaluate(
        (h) => {
          location.hash = h;
        },
        link.replace(/^[^#]*/, ""),
      );
      const name = ana.getByRole("textbox", { name: "Your name" });
      // Remembered from the last time.
      if (!(await name.inputValue())) await name.fill("Ana");
      await ana.getByRole("button", { name: "Sit down" }).click();
      await ana.getByRole("button", { name: /copy the code/ }).click();
      film(wall, await clipboard(ana));
      await expect(gm.getByText("Ana is at the table.").first()).toBeVisible({ timeout: 15_000 });
      await expect(ana.getByRole("img", { name: "Your code for the GM" })).toHaveCount(0, { timeout: 15_000 });
      film(wall, undefined);
    };
    await sit();
    await gm.screenshot({ path: "e2e-screenshots/tonight-camera.png" });
    await ana.getByRole("button", { name: "Play Pip Underbridge" }).click();
    await expect(ana.getByText("You're Pip Underbridge now.")).toBeVisible();

    // The phone starts Weaver again: the GM hears that Ana left, and she sits down again as the same player.
    ana.on("dialog", (d) => void d.accept());
    await ana.reload();
    await expect(gm.getByText("Ana left the table.")).toBeVisible({ timeout: 30_000 });
    await sit();
    await expect(ana.getByRole("button", { name: "You're at the table" })).toBeVisible();
    // Pip is still hers, so there's nobody to choose.
    await expect(ana.getByRole("dialog", { name: "Who will you be?" })).toHaveCount(0);
    await expect(table.getByRole("listitem")).toHaveCount(1);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
