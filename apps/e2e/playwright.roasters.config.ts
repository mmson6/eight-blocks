import { defineConfig } from "@playwright/test";
import app, { sizeOf } from "./playwright.app.config";
import type { Os } from "./src/app";
import { results } from "./src/folder";

// The app for roasteries in a browser: on an iPhone, on an iPad that lies on a counter, and on an Android tablet that stands. `pnpm --filter
// @eightblocks/roasters browser` makes it.

/** The app goes by what the browser says of itself when somebody adds this device to a shop: a phone has no place there, and a tablet has one. */
const SAYS = {
  iphone: "iPhone; CPU iPhone OS 26_0 like Mac OS X",
  ipad: "iPad; CPU OS 26_0 like Mac OS X",
  android: "Linux; Android 16; Pixel 10",
  tablet: "Linux; Android 16; SM-X210",
} as const;
const device = (name: keyof typeof SAYS, width: number, height: number) => ({
  userAgent: `Mozilla/5.0 (${SAYS[name]}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 ${name === "iphone" || name === "android" ? "Mobile " : ""}Safari/537.36`,
  viewport: sizeOf(width, height),
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});

export default defineConfig<object, { os: Os }>({
  ...app,
  testDir: "roasters",
  globalTeardown: "./src/lists-of-the-roasters.ts",
  outputDir: `${results}/roasters`,
  projects: [
    { name: "iphone", use: { ...device("iphone", 402, 874), os: "ios" } },
    { name: "ipad", use: { ...device("ipad", 1180, 820), os: "ios" } },
    { name: "android", use: { ...device("android", 412, 915), os: "android" } },
    { name: "tablet", use: { ...device("tablet", 800, 1280), os: "android" } },
  ],
});
