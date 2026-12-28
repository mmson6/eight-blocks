import { existsSync } from "node:fs";
import type { Page } from "@playwright/test";

/** With E2E_SHOTS=folder the tests keep a picture of each screen, once everything on it has come. A second one of the same gets a number. */
export async function picture(page: Page, name: string): Promise<void> {
  const isThere = () =>
    [...document.images].every((i) => i.complete || !i.checkVisibility({ visibilityProperty: true }));
  await page.waitForFunction(isThere, undefined, { timeout: 3000 }).catch(() => undefined);
  await page.waitForTimeout(450);
  let n = 1;
  while (existsSync(`${name}${n > 1 ? `-${n}` : ""}.jpg`)) n++;
  await page.screenshot({ path: `${name}${n > 1 ? `-${n}` : ""}.jpg`, type: "jpeg", quality: 85 });
}
