import { defineConfig } from "@playwright/test";
import app from "./playwright.app.config";
import type { Os } from "./src/app";

// The app for roasteries in a browser: on an iPhone, on an iPad that lies on a counter, and on an Android tablet that stands. `pnpm --filter
// @eightblocks/roasters browser` makes it.

const device = (width: number, height: number) => ({
  viewport: { width, height },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});

export default defineConfig<object, { os: Os }>({
  ...app,
  testDir: "roasters",
  globalTeardown: "./src/lists-of-the-roasters.ts",
  outputDir: "../../test-results/roasters",
  projects: [
    { name: "iphone", use: { ...device(402, 874), os: "ios" } },
    { name: "ipad", use: { ...device(1180, 820), os: "ios" } },
    { name: "android", use: { ...device(412, 915), os: "android" } },
    { name: "tablet", use: { ...device(800, 1280), os: "android" } },
  ],
});
