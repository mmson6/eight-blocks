import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Browser } from "@playwright/test";
import { BEEN_HERE, likeAPhone, Phone } from "./app";
import type { PhoneAtWork } from "./roasters";
import type { Given } from "./test";

const APP = path.resolve(import.meta.dirname, "../../mobile");

/**
 * The app of a customer on a phone of its own, beside the device of the shop and in the same pretend world. So one test sees what both of them
 * say. It has a small server of its own, because the app for roasteries stands at the address of the other one.
 */
export async function customerBeside(
  shop: PhoneAtWork,
  browser: Browser,
  given: Given,
  worker: number,
): Promise<{ readonly phone: Phone; readonly close: () => Promise<void> }> {
  if (!existsSync(path.join(APP, "dist/browser/index.html")))
    throw new Error(
      "This test needs the app of the customer, too: pnpm --filter @eightblocks/mobile browser",
    );
  const port = 3600 + Number(process.env.E2E_PORTS ?? 0) + worker;
  const url = `http://localhost:${port}`;
  const server = spawn(process.execPath, ["scripts/serve.mjs"], {
    cwd: APP,
    stdio: "ignore",
    env: { ...process.env, PORT: String(port), API_URL: shop.url, APP_FOLDER: APP, BESIDE: "yes" },
  });
  const context = await browser.newContext({
    baseURL: url,
    viewport: { width: 402, height: 874 },
    isMobile: true,
    hasTouch: true,
    locale: "en-US",
    timezoneId: "America/Chicago",
  });
  const close = async () => {
    await context.close();
    server.kill();
  };
  try {
    for (
      let i = 0;
      i < 80 &&
      !(await fetch(`${url}/index.html`).then(
        (r) => r.ok,
        () => false,
      ));
      i++
    )
      await new Promise((later) => setTimeout(later, 100));
    const page = await context.newPage();
    await likeAPhone(page, given, { os: shop.os }, BEEN_HERE);
    return { phone: new Phone(page, given, url, shop.os), close };
  } catch (error) {
    await close();
    throw error;
  }
}
