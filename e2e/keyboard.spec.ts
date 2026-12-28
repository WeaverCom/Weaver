// Keyboard only: the flows from the accessibility walkthrough (create a character, level up, Play with hit
// points, spell slots and conditions, the compendium, a fight in a campaign) done with Tab, arrows, Enter and
// typing, never the mouse. Every control is reached by pressing Tab (so it's in the tab order), must show
// where focus is when it gets there, and focus must never fall back to the page after an action.
import { expect, test, type Locator, type Page } from "@playwright/test";

/** Describes the focused element, for failure messages. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    if (!a || a === document.body) return "(page)";
    const name = a.getAttribute("aria-label") ?? a.textContent?.trim().replace(/\s+/g, " ").slice(0, 40) ?? "";
    return `${a.tagName.toLowerCase()}${a.getAttribute("role") ? `[${a.getAttribute("role")}]` : ""} "${name}"`;
  });

/** Presses Tab until `target` has focus. Fails if it's never reached, or if focus doesn't show on it. */
async function tabTo(page: Page, target: Locator, max = 300) {
  await target.waitFor();
  for (let i = 0; i <= max; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) {
      const visible = await target.evaluate((el) => {
        const s = getComputedStyle(el);
        const outline = s.outlineStyle !== "none" && Number.parseFloat(s.outlineWidth) > 0;
        return outline || s.boxShadow !== "none";
      });
      expect(visible, `focus isn't visible on ${await focused(page)}`).toBe(true);
      return;
    }
    await page.keyboard.press("Tab");
  }
  // Only now, for the message: asking at every stop made these long walks half as slow again.
  const stops: string[] = [];
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    stops.push(await focused(page));
  }
  throw new Error(`Never reached ${target} with Tab. The next stops are:\n  ${stops.join("\n  ")}`);
}

/** Focus must stay on something after an action (not drop to the page, where a keyboard user is lost). */
async function focusKept(page: Page, after: string) {
  await expect.poll(() => focused(page), { message: `focus was lost after ${after}`, timeout: 2000 }).not.toBe("(page)");
}

/** Moves to a tab in a tab list with the arrow keys (tabs are one stop in the tab order). */
async function arrowToTab(page: Page, list: Locator, name: RegExp) {
  await tabTo(page, list.getByRole("tab", { selected: true }));
  const selected = () => list.getByRole("tab", { selected: true }).textContent();
  for (let i = 0; i < 12; i++) {
    const at = await selected();
    if (await list.getByRole("tab", { name, selected: true }).count()) return;
    await page.keyboard.press("ArrowRight");
    // Let each press land before looking again: on a slow machine a second one would overshoot the tab.
    await expect.poll(selected).not.toBe(at);
  }
  throw new Error(`Couldn't reach the tab ${name} with the arrow keys`);
}

/** Picks an option in a select by typing its name. */
async function choose(page: Page, select: Locator, option: string) {
  await tabTo(page, select);
  // Hold on to the element itself: its text changes as the choice does.
  const el = await select.elementHandle();
  const expanded = () => el!.getAttribute("aria-expanded");
  await page.keyboard.press("Enter");
  await expect.poll(expanded).toBe("true");
  // The list takes focus once it's open; type at a person's pace from there.
  await expect.poll(() => focused(page)).toContain("[option]");
  await page.keyboard.type(option, { delay: 50 });
  await page.keyboard.press("Enter");
  await expect.poll(expanded).toBe("false");
  await focusKept(page, `choosing ${option}`);
}

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });

async function quickBuild(page: Page, cls: string) {
  await tabTo(page, page.getByRole("button", { name: "New character" }).last());
  await page.keyboard.press("Enter");
  // The keyboard is already on the first of the rules.
  await expect(page.getByRole("button", { name: /2024 rules/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("button", { name: "Quick build" }));
  await page.keyboard.press("Enter");
  await choose(page, page.getByRole("combobox").filter({ hasText: "Choose a class" }), cls);
  await tabTo(page, page.getByRole("button", { name: "Build me a ready character" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: /Build/ })).toBeVisible();
  await focusKept(page, "building the character");
}

// Hundreds of key presses, one at a time: long on a busy machine, without anything being stuck.
test.describe.configure({ timeout: 90_000 });

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "The whole table, one thread." })).toBeVisible();
});

test("creates a character and levels it up with the keyboard", async ({ page }) => {
  await quickBuild(page, "Fighter");
  await tabTo(page, page.getByRole("button", { name: /^Class/ }).first());
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("button", { name: "Level up to 2" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Level up to 3" })).toBeVisible();
  await focusKept(page, "levelling up");

  // A confirmation dialog: opens with the keyboard, Escape closes it and focus goes back where it was.
  const remove = page.getByRole("button", { name: "Remove level 2" });
  await tabTo(page, remove);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(remove).toBeFocused();
});

test("plays a character with the keyboard: hit points, spell slots, conditions", async ({ page }) => {
  await quickBuild(page, "Wizard");
  await arrowToTab(page, page.getByRole("tablist").first(), /^Play/);
  await expect(page.getByRole("button", { name: "Take damage" })).toBeVisible();

  const hp = page.getByRole("button", { name: "Hit points" }).locator("xpath=../following-sibling::p[1]");
  const before = await hp.innerText();
  await tabTo(page, page.getByRole("spinbutton", { name: "Amount" }));
  await page.keyboard.type("3");
  await tabTo(page, page.getByRole("button", { name: "Take damage" }));
  await page.keyboard.press("Enter");
  await expect(hp).not.toHaveText(before);
  await focusKept(page, "taking damage");
  // The thread is pulled with the arrow keys too.
  const thread = page.getByRole("slider", { name: "Hit points" });
  const left = Number(await thread.inputValue());
  await thread.focus();
  await page.keyboard.press("ArrowRight");
  await expect(hp).toHaveText(new RegExp(`^${left + 1}\\b`));

  const sections = page.getByRole("tablist").filter({ has: page.getByRole("tab", { name: /^Spells/ }) });
  await arrowToTab(page, sections, /^Spells/);
  await tabTo(page, page.getByRole("button", { name: "Use level 1 slot" }).first());
  await page.keyboard.press("Enter");
  await expect(page.getByRole("group", { name: "level 1 slot: 1 of 2 left" })).toBeVisible();
  await focusKept(page, "using a spell slot");

  await arrowToTab(page, sections, /^Rest/);
  await choose(page, page.getByRole("combobox", { name: "Add condition" }), "Prone");
  await expect(page.getByText("Prone").first()).toBeVisible();

  // A menu opens with Enter and closes with Escape, giving focus back to its button.
  const more = page.getByRole("button", { name: "More actions" });
  await tabTo(page, more);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(more).toBeFocused();
});

test("looks up a spell in the compendium with the keyboard", async ({ page }) => {
  await tabTo(page, nav(page, "Compendium"));
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("textbox", { name: "Search the compendium" }));
  await page.keyboard.type("Fireball");
  await tabTo(page, page.getByRole("list", { name: "Results" }).getByRole("button").first());
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Fireball", exact: true })).toBeVisible();
  await focusKept(page, "opening a compendium entry");
});

test("runs a fight in a campaign with the keyboard", async ({ page }) => {
  await tabTo(page, nav(page, "Campaigns"));
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("button", { name: "New campaign" }).first());
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await tabTo(page, dialog.getByRole("textbox").first());
  await page.keyboard.type("Keyboard campaign");
  await tabTo(page, dialog.getByRole("button", { name: "Create" }));
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await focusKept(page, "creating a campaign");

  await tabTo(page, page.getByRole("button", { name: /^Combat$/ }));
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByLabel("How many creatures"));
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("2");
  await tabTo(page, page.getByRole("textbox", { name: "Search the compendium" }));
  await page.keyboard.type("Goblin Warrior");
  await tabTo(page, page.getByRole("button", { name: "Add 2 to the fight" }).first());
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listitem").filter({ hasText: "Goblin Warrior 2" }).first()).toBeVisible();
  await focusKept(page, "adding creatures to the fight");
});

test("Tab goes past a message that pops up, both ways, and closing it gives focus back", async ({ page }) => {
  await quickBuild(page, "Wizard");
  await arrowToTab(page, page.getByRole("tablist").first(), /^Play/);
  const sections = page.getByRole("tablist").filter({ has: page.getByRole("tab", { name: /^Spells/ }) });
  await arrowToTab(page, sections, /^Rest/);
  await choose(page, page.getByRole("combobox", { name: "Add condition" }), "Prone");

  // The message comes after everything else on the page, so the page's first control comes next.
  const close = page.getByRole("button", { name: "Close toast" });
  const last = page.getByRole("button", { name: "Mark as dead" });
  const first = page.getByRole("button", { name: "Weaver", exact: true });
  await tabTo(page, close);
  // Past the end of the page focus may stop at the browser itself once, before it starts over.
  await tabTo(page, first, 2);
  await page.keyboard.press("Shift+Tab");
  if ((await focused(page)) === "(page)") await page.keyboard.press("Shift+Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(last).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Retire" })).toBeFocused();

  await tabTo(page, close);
  await page.keyboard.press("Enter");
  await expect(close).toHaveCount(0);
  await expect(last).toBeFocused();
});
