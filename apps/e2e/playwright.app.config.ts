import path from "node:path";
import { defineConfig } from "@playwright/test";
import type { Os } from "./src/app";
import { results } from "./src/folder";

// Our app in a browser that looks like a phone, once as an iPhone and once as an Android phone. `pnpm --filter @eightblocks/mobile
// browser` makes it. Real phones do the rest: apps/mobile/flows.

/** E2E_SIZE=375x667: the same tests on a smaller or larger screen. */
export function sizeOf(width: number, height: number): { readonly width: number; readonly height: number } {
  const [w = width, h = height] = process.env.E2E_SIZE?.split("x").map(Number) ?? [];
  return { width: w, height: h };
}

const phone = (width: number, height: number) => ({
  viewport: sizeOf(width, height),
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});

export default defineConfig<object, { os: Os }>({
  testDir: "app",
  globalTeardown: "./src/lists-of-the-app.ts",
  outputDir: `${results}/app`,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: Number(process.env.E2E_WORKERS ?? 3),
  timeout: 60_000,
  expect: { timeout: 8_000 },
  reporter: process.env.CI
    ? [["github"], ["html", { outputFolder: "../../playwright-report/app", open: "never" }]]
    : "line",
  use: {
    browserName: "chromium",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    actionTimeout: 10_000,
    locale: "en-US",
    // E2E_ZONE=Asia/Seoul: their phone is on a trip, and every hour is still the hour of the shop.
    timezoneId: process.env.E2E_ZONE ?? "America/Chicago",
    // Every camera of these phones sees a bag of coffee on a counter. What is not named here the browser refuses.
    permissions: ["camera", "clipboard-write"],
    launchOptions: {
      args: [
        "--use-fake-device-for-media-stream",
        `--use-file-for-fake-video-capture=${path.resolve(import.meta.dirname, "pictures/counter.mjpeg")}`,
      ],
      // A computer that has its own Chrome, and none of Playwright.
      ...(process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : {}),
    },
  },
  projects: [
    { name: "iphone", use: { ...phone(402, 874), os: "ios" } },
    { name: "android", use: { ...phone(412, 915), os: "android" } },
  ],
});
