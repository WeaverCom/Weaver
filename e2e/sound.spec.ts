// Sound for the table: a scene plays for real (measured at the speakers' end), its mix changes, it goes on
// while the GM moves around, and an own file can be added.
import { expect, test, type Page } from "@playwright/test";

/** A WAV file: a tone of so many seconds. */
function tone(seconds: number): Buffer {
  const rate = 8000;
  const n = rate * seconds;
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(9000 * Math.sin((i / rate) * 2 * Math.PI * 440)), 44 + i * 2);
  return b;
}
/** The loudest moment within half a second, from what reaches the device's output. */
const loudness = (page: Page) =>
  page.evaluate(async () => {
    const a = (window as unknown as { heard?: AnalyserNode }).heard;
    if (!a) return 0;
    let most = 0;
    for (let i = 0; i < 10; i++) {
      const d = new Float32Array(a.fftSize);
      a.getFloatTimeDomainData(d);
      most = Math.max(most, Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length));
      await new Promise((r) => setTimeout(r, 50));
    }
    return most;
  });

for (const [device, viewport] of [
  ["computer", { width: 1280, height: 800 }],
  ["phone", { width: 360, height: 740 }],
] as const)
  test.describe(device, () => {
    const phone = device === "phone";
    test.use({ viewport, isMobile: phone, hasTouch: phone, reducedMotion: "reduce" });

    test("a GM mixes and plays a scene", async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem("weaver.webNoticeSeen", "1");
        const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
        AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
          if (to === this.context.destination) {
            const a = this.context.createAnalyser();
            connect.call(this, a);
            (window as unknown as { heard: AnalyserNode }).heard = a;
          }
          return connect.call(this, to);
        } as typeof AudioNode.prototype.connect;
      });
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      await page.goto("./");
      if (phone) await page.getByRole("button", { name: "Open menu" }).click();
      const main = page.getByRole("navigation", { name: "Main" });
      await main.getByRole("button", { name: /^Campaigns/ }).click();
      await page
        .getByRole("button", { name: /New campaign|Create a campaign/ })
        .first()
        .click();
      const make = page.getByRole("button", { name: /^Create/ }).last();
      if (await page.getByRole("dialog").count()) {
        await page.getByRole("dialog").getByRole("textbox").first().fill("Table night");
        await make.click();
      }
      if (phone) {
        await page.getByRole("combobox", { name: "Campaign section" }).click();
        await page.getByRole("option", { name: "Sound" }).click();
      } else await page.getByRole("navigation", { name: "Campaign sections" }).getByRole("button", { name: "Sound" }).click();

      // The tavern: guests, a fire and music. Fewer or more guests, at a tap.
      await expect(page.getByRole("button", { name: "Tavern", exact: true })).toHaveAttribute("aria-pressed", "true");
      await page.screenshot({ path: `e2e-screenshots/sound-${device}.png` });
      await page.getByRole("button", { name: "Play scene" }).click();
      await expect.poll(() => loudness(page), { timeout: 15_000 }).toBeGreaterThan(0.005);
      const guests = page.getByRole("group", { name: "How much: Tavern guests" });
      await guests.getByText("Packed").click();
      await expect(guests.getByRole("radio", { name: "Packed" })).toBeChecked();

      // Another sound, and one from the device.
      await page.getByRole("button", { name: "Add a sound" }).click();
      const picker = page.getByRole("dialog", { name: "Add a sound" });
      if (phone) {
        await picker.getByRole("combobox", { name: "Kinds of sound" }).click();
        await page.getByRole("option", { name: "At sea" }).click();
      } else await picker.getByRole("button", { name: "At sea" }).click();
      await expect(picker.getByRole("button", { name: "Seagulls" })).toBeVisible();
      await page.screenshot({ path: `e2e-screenshots/sound-add-${device}.png` });
      await picker.getByRole("searchbox").fill("rain");
      await picker.getByRole("button", { name: "Rain", exact: true }).click();
      await expect(picker.getByRole("button", { name: "Rain", exact: true })).toHaveAttribute("aria-pressed", "true");
      await picker.locator('input[type="file"][accept="audio/*"]').setInputFiles({ name: "Town bell.wav", mimeType: "audio/wav", buffer: tone(2) });
      await expect(picker.getByRole("button", { name: "Town bell", exact: true })).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.press("Escape");
      for (const added of ["Rain", "Town bell"]) await expect(page.getByRole("group", { name: `How much: ${added}` })).toBeVisible();
      await page
        .locator('input[type="file"][accept="audio/*"]')
        .last()
        .setInputFiles({ name: "My song.wav", mimeType: "audio/wav", buffer: tone(10) });
      await expect(page.getByText("My song")).toBeVisible();
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(wide).toBeLessThanOrEqual(viewport.width + 1);
      await page.screenshot({ path: `e2e-screenshots/sound-playing-${device}.png`, fullPage: true });

      // Back to how Weaver made it: one scene, then all of them, a deleted one included.
      const more = async (item: string, confirm: string) => {
        await page.getByRole("button", { name: "More for scenes" }).click();
        if (item === "Reset this scene") await page.screenshot({ path: `e2e-screenshots/sound-reset-${device}.png` });
        await page.getByRole("menuitem", { name: item }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: confirm, exact: true }).click();
      };
      await more("Reset this scene", "Reset");
      await expect(page.getByRole("group", { name: "How much: Rain" })).toHaveCount(0);
      await expect(guests.getByRole("radio", { name: "Some" })).toBeChecked();
      await page.getByRole("button", { name: "Market", exact: true }).click();
      await more("Delete scene", "Delete");
      await expect(page.getByRole("button", { name: "Market", exact: true })).toHaveCount(0);
      await more("Reset all scenes", "Reset all");
      await expect(page.getByRole("button", { name: "Market", exact: true })).toBeVisible();

      // It goes on elsewhere in Weaver, with its own button to change scene or stop.
      if (phone) await page.getByRole("button", { name: "Open menu" }).click();
      await main.getByRole("button", { name: /^Compendium/ }).click();
      expect(await loudness(page)).toBeGreaterThan(0.005);
      await page.getByRole("button", { name: "Sound, playing" }).click();
      const panel = page.getByRole("dialog", { name: "Sound" });
      await panel.getByRole("button", { name: "Dungeon" }).click();
      await expect(panel.getByRole("button", { name: "Dungeon" })).toHaveAttribute("aria-pressed", "true");
      await page.screenshot({ path: `e2e-screenshots/sound-button-${device}.png` });
      await expect.poll(() => loudness(page), { timeout: 15_000 }).toBeGreaterThan(0.002);
      await panel.getByRole("button", { name: "Stop" }).click();
      await expect.poll(() => loudness(page), { timeout: 10_000 }).toBeLessThan(0.0005);
      await page.keyboard.press("Escape");

      // Kept: the mix is there after a reload, and nothing plays by itself.
      await page.waitForTimeout(600);
      await page.reload();
      await expect(page.getByRole("button", { name: "Sound", exact: true })).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  });
