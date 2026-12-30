import { defineConfig, devices } from "@playwright/test";
import { results } from "./src/folder";

// The whole product in a real browser, on a computer, an Android phone and an iPhone. Everything of ours is real. Only
// the companies outside are fakes, and they behave like the real ones (apps/stage).

/** Where only Chromium is installed, the iPhone runs in it too, with the size of an iPhone. CI has all three. */
const onlyChromium = process.env.E2E_ENGINES === "chromium";

export default defineConfig({
  testDir: "tests",
  globalTeardown: "./src/lists.ts",
  outputDir: results,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: Number(process.env.E2E_WORKERS ?? 3),
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: process.env.CI
    ? [["github"], ["html", { outputFolder: "../../playwright-report", open: "never" }]]
    : "line",
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "en-US",
    timezoneId: process.env.E2E_ZONE ?? "America/Chicago",
  },
  projects: [
    { name: "computer", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
    { name: "android", use: { ...devices["Pixel 7"] } },
    {
      name: "iphone",
      use: { ...devices["iPhone 15"], ...(onlyChromium ? { browserName: "chromium" as const } : {}) },
    },
    // Every week (.github/workflows/weekly.yml).
    ...(process.env.E2E_WEEKLY === "1"
      ? [
          { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1280, height: 900 } } },
          { name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1280, height: 900 } } },
        ]
      : []),
  ],
});
