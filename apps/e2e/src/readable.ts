import { expect, type Page } from "@playwright/test";

/**
 * Nobody misses a word: no box cuts words off because it does not grow with them, and no line lies over another. A line that ends in "…" on
 * purpose is all right, and so is what moves.
 */
export async function isReadable(page: Page): Promise<void> {
  let wrong = await unreadable(page);
  // What a script places comes a moment after the rest.
  for (let i = 0; i < 5 && wrong.length > 0; i++) {
    await page.waitForTimeout(150);
    wrong = await unreadable(page);
  }
  expect.soft(wrong, `every word on ${page.url()} can be read`).toEqual([]);
}

const unreadable = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const top = [...document.querySelectorAll("[role=dialog], [role=alertdialog]")].at(-1) ?? document.body;
    interface Words {
      readonly e: Element;
      readonly box: DOMRect;
      readonly mover: Element | null;
    }
    const says = (e: Element) => (e.textContent ?? "").trim().slice(0, 30);
    const isMoving = (e: Element) => /auto|scroll/.test(getComputedStyle(e).overflowY);
    const all: Words[] = [];
    const wrong: string[] = [];
    for (const e of top.querySelectorAll("*")) {
      const own = [...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      if (own.length === 0 || e.closest("svg, [aria-hidden=true]")) continue;
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const range = document.createRange();
      range.setStartBefore(own[0] as Node);
      range.setEndAfter(own.at(-1) as Node);
      const box = range.getBoundingClientRect();
      const style = getComputedStyle(e);
      const isShort = style.webkitLineClamp !== "none" || style.textOverflow === "ellipsis";
      let mover: Element | null = null;
      for (let a: Element | null = e; a && a !== document.body; a = a.parentElement) {
        if (isMoving(a)) {
          mover = a;
          break;
        }
        if (isShort || getComputedStyle(a).overflowY === "visible") continue;
        const { top: from, bottom: to } = a.getBoundingClientRect();
        if (box.bottom > to + 3 || box.top < from - 3) {
          wrong.push(`cut off: ${says(e)}`);
          break;
        }
      }
      all.push({ e, box: isShort ? e.getBoundingClientRect() : box, mover });
    }
    all.forEach((a, i) => {
      for (const b of all.slice(i + 1)) {
        // The bars and buttons of a page stay while the rest moves below them.
        if (a.mover !== b.mover || a.e.contains(b.e) || b.e.contains(a.e)) continue;
        const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const high = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (wide > 3 && high > 5) wrong.push(`one over the other: ${says(a.e)} | ${says(b.e)}`);
      }
    });
    return wrong.slice(0, 8);
  });
