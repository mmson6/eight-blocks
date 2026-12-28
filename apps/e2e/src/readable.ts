import { expect, type Page } from "@playwright/test";

/**
 * Nobody misses a word: no box cuts words off because it does not grow with them, none breaks in the middle, and no line lies over another. A line that ends in "…" on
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

/** A page that has just been opened is empty for a moment, and nothing is wrong with an empty page. */
export const hasWords = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => {
    const top =
      [...document.querySelectorAll("[role=dialog], [role=alertdialog]")]
        .filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        .at(-1) ?? document.body;
    return [...top.querySelectorAll("*")].some(
      (e) =>
        [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) &&
        !e.closest("[role=tablist], script, style") &&
        e.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    );
  });

const unreadable = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const top =
      [...document.querySelectorAll("[role=dialog], [role=alertdialog]")]
        .filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        .at(-1) ?? document.body;
    interface Words {
      readonly e: Element;
      readonly box: DOMRect;
      readonly mover: Element | null;
    }
    const says = (e: Element) => (e.textContent ?? "").trim().slice(0, 30);
    const isMoving = (e: Element) => /auto|scroll/.test(getComputedStyle(e).overflowY);
    const all: Words[] = [];
    const wrong: string[] = [];
    /** A word that is wider than its place goes on in the next line, without anything that says so. */
    const broken = (texts: readonly Node[]): readonly string[] =>
      texts.flatMap((node) =>
        [...(node.textContent ?? "").matchAll(/[\p{L}\p{N}]{4,}/gu)].flatMap((word) => {
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
          return lines.size > 1 ? [`broken: ${word[0]}`] : [];
        }),
      );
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
        if (box.bottom - box.height * 0.14 > to + 1 || box.top + box.height * 0.14 < from - 1) {
          wrong.push(`cut off: ${says(e)}`);
          break;
        }
      }
      if (!isShort) wrong.push(...broken(own));
      all.push({ e, box: isShort ? e.getBoundingClientRect() : box, mover });
    }
    /** Something without a hole lies between them, so only one of them is there to be read. */
    const isHidden = (a: Element, b: Element): boolean =>
      [
        [a, b],
        [b, a],
      ].some(([from, other]) => {
        for (let e = from as Element | null; e && !e.contains(other as Element); e = e.parentElement)
          if (/^rgb\(|^color\([^/]*\)$|^oklch\([^/]*\)$/.test(getComputedStyle(e).backgroundColor))
            return true;
        return false;
      });
    // The box of a letter is higher than the letter.
    const topOf = ({ box }: Words) => box.top + box.height * 0.14;
    const endOf = ({ box }: Words) => box.bottom - box.height * 0.14;
    all.forEach((a, i) => {
      for (const b of all.slice(i + 1)) {
        // The bars and buttons of a page stay while the rest moves below them.
        if (a.mover !== b.mover || a.e.contains(b.e) || b.e.contains(a.e)) continue;
        const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const high = Math.min(endOf(a), endOf(b)) - Math.max(topOf(a), topOf(b));
        if (wide > 3 && high > 3 && !isHidden(a.e, b.e))
          wrong.push(`one over the other: ${says(a.e)} | ${says(b.e)}`);
      }
    });
    return wrong.slice(0, 8);
  });
