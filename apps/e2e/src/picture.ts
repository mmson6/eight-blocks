import { existsSync, writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";

/** Every word that somebody can read there, from the top to the bottom, one line for each piece of text. */
const readable = (): string => {
  const lines: { readonly y: number; readonly x: number; readonly text: string }[] = [];
  const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = all.nextNode(); node; node = all.nextNode()) {
    const text = node.textContent?.replace(/\s+/g, " ").trim();
    const parent = node.parentElement;
    if (!text || !parent?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const { left, top, width, height } = range.getBoundingClientRect();
    const seen = document.elementFromPoint(left + width / 2, top + Math.min(height / 2, 12));
    // What lies below a sheet or outside of the window is not there for anybody.
    if (seen && (parent.contains(seen) || seen.contains(parent))) lines.push({ y: top, x: left, text });
  }
  return lines
    .sort((a, b) => (Math.abs(a.y - b.y) > 6 ? a.y - b.y : a.x - b.x))
    .map((l) => l.text)
    .join("\n");
};

/**
 * With E2E_SHOTS=folder the tests keep a picture of each screen, once everything on it has come, and beside it its words. A second one of the
 * same gets a number.
 */
export async function picture(page: Page, name: string): Promise<void> {
  const isThere = () =>
    [...document.images].every((i) => i.complete || !i.checkVisibility({ visibilityProperty: true }));
  await page.waitForFunction(isThere, undefined, { timeout: 3000 }).catch(() => undefined);
  await page.waitForTimeout(450);
  let n = 1;
  while (existsSync(`${name}${n > 1 ? `-${n}` : ""}.jpg`)) n++;
  const file = `${name}${n > 1 ? `-${n}` : ""}`;
  await page.screenshot({ path: `${file}.jpg`, type: "jpeg", quality: 85 });
  writeFileSync(`${file}.txt`, `${await page.evaluate(readable)}\n`);
}
