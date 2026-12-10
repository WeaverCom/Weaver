// End-to-end tests: the website build (as deployed to GitHub Pages) driven in a real browser.
// Run with: npm run build:pages && npm run e2e   (needs `npx playwright install chromium` once)
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // One retry on CI only to tell a flaky test from a broken one in the report; a test that passes only on
  // the retry still fails the run, so flakiness gets fixed instead of hidden.
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4173/Weaver/",
    viewport: { width: 1280, height: 800 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } }],
  webServer: {
    command: "npx vite preview --base /Weaver/ --port 4173 --strictPort",
    url: "http://localhost:4173/Weaver/",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
