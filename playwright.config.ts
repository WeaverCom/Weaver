// End-to-end tests: the website build (as deployed to GitHub Pages) driven in a real browser.
// Run with: npm run verify -- e2e (all of them), or npm run verify -- calendar picker (only those files).
// Needs `npx playwright install chromium` once, or WEAVER_CHROMIUM with the path of a Chromium you have.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  // GitHub's machines have four cores.
  workers: process.env.CI ? 3 : "60%",
  forbidOnly: !!process.env.CI,
  // One retry on CI only to tell a flaky test from a broken one in the report; a test that passes only on
  // the retry still fails the run, so flakiness gets fixed instead of hidden. Not on Safari's engine, which on a
  // slow machine now and then stops drawing a fixed bar: there, the retry counts and the report still shows it.
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI && !process.env.WEAVER_WEBKIT,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4173/",
    viewport: { width: 1280, height: 800 },
    // The offline worker would answer requests before the tests see them; website-update.spec.ts turns it on.
    serviceWorkers: "block",
    // Recording every test makes them about a third slower: only a retry on CI is recorded. For a trace of a local
    // failure, add --trace on.
    trace: "on-first-retry",
    // A button that isn't there fails the test in seconds, not at the end of its time.
    actionTimeout: process.env.CI ? 20_000 : 8_000,
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 }, launchOptions: { executablePath: process.env.WEAVER_CHROMIUM || undefined } },
    },
    // Safari's engine, which every browser on an iPhone uses. Only when asked for: WEAVER_WEBKIT=1 npm run e2e -- --project=webkit
    // Colours, names and labels are the same in every browser: checked once, on Chromium.
    ...(process.env.WEAVER_WEBKIT
      ? [
          {
            name: "webkit",
            // Two devices at one table need Chromium's switches: a camera that isn't there, and addresses it would hide.
            testIgnore: ["a11y.spec.ts", "screenshots.spec.ts", "table.spec.ts", "battle.spec.ts"],
            timeout: 60_000,
            expect: { timeout: 15_000 },
            use: { ...devices["Desktop Safari"], viewport: { width: 1280, height: 800 } },
          },
        ]
      : []),
  ],
  webServer: {
    command: "npx vite preview --base / --port 4173 --strictPort",
    url: "http://localhost:4173/",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
