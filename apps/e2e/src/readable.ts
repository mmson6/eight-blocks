import { expect, type Page } from "@playwright/test";

/**
 * Nobody misses a word: no box cuts words off because it does not grow with them, none breaks in the middle, no line lies over another, and
 * nothing lies over a line. A line that ends in "…" on purpose is all right, and so is what moves: a bar may lie over words that come out from
 * under it.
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
      [...document.querySelectorAll("[role=dialog], [role=alertdialog], [data-testid=layer]")]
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
      [...document.querySelectorAll("[role=dialog], [role=alertdialog], [data-testid=layer]")]
        .filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        .at(-1) ?? document.body;
    interface Words {
      readonly e: Element;
      readonly box: DOMRect;
      readonly mover: Element | null;
    }
    const says = (e: Element) => (e.textContent ?? "").trim().slice(0, 30);
    /** It moves, and not only could. One that is as high as what stands in it stays where it is, and what is around it cuts the rest off. */
    const moves = (e: Element, style: CSSStyleDeclaration, way: "X" | "Y") =>
      /auto|scroll/.test(style[`overflow${way}`]) &&
      (way === "Y" ? e.scrollHeight > e.clientHeight + 1 : e.scrollWidth > e.clientWidth + 1);
    const glass = new DOMRect(0, 0, innerWidth, innerHeight);
    const all: Words[] = [];
    const wrong: string[] = [];
    /** An email and an address in the web are one long word, and half of a line is often too short for it. */
    const isAddress = (text: string, at: number): boolean => {
      const from = text.slice(0, at).search(/\S*$/);
      return /@|\w\.\w{2,}|:\d/.test(text.slice(from).split(/\s/)[0] ?? "");
    };
    /** A word that is wider than its place goes on in the next line, without anything that says so. */
    const broken = (texts: readonly Node[]): readonly string[] =>
      texts.flatMap((node) =>
        [...(node.textContent ?? "").matchAll(/[\p{L}\p{N}]{4,}/gu)].flatMap((word) => {
          if (isAddress(node.textContent ?? "", word.index)) return [];
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          const parts = [...range.getClientRects()];
          const lines = new Set(parts.map((r) => Math.round(r.top)));
          // "Konstantinopoulos" in the largest letters is wider than any phone.
          if (parts.reduce((sum, r) => sum + r.width, 0) > innerWidth - 100) return [];
          return lines.size > 1 ? [`broken: ${word[0]}`] : [];
        }),
      );
    for (const e of top.querySelectorAll("*")) {
      const own = [...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      // What stands in a box for writing moves in it. The button below a row that is pushed aside is there only then.
      // A map goes on behind its edge, and the names on it do, too.
      if (
        own.length === 0 ||
        e.closest("svg, textarea, [aria-hidden=true], [data-testid=drawer], [data-testid=map]")
      )
        continue;
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const range = document.createRange();
      range.setStartBefore(own[0] as Node);
      range.setEndAfter(own.at(-1) as Node);
      const style = getComputedStyle(e);
      const isShort = style.webkitLineClamp !== "none" || style.textOverflow === "ellipsis";
      const box = isShort ? e.getBoundingClientRect() : range.getBoundingClientRect();
      // The space at the end of a line hangs over its edge, and nobody misses it.
      const slack = Math.max(3, Number.parseFloat(style.fontSize) * 0.35);
      let mover: Element | null = null;
      let movesAcross = false;
      // A card has round corners and a ground of its own. What lies over its edge on purpose stands there by itself.
      let card: Element | null | undefined;
      for (let a: Element | null = isShort ? e.parentElement : e; a; a = a.parentElement) {
        const its = getComputedStyle(a);
        const edge = a === document.documentElement ? glass : a.getBoundingClientRect();
        const isGlass = a === document.documentElement;
        if (card === undefined && its.position === "absolute") card = null;
        if (card === undefined && its.borderRadius !== "0px" && /^rgb\(/.test(its.backgroundColor)) {
          card = a;
          if (box.right > edge.right + slack || box.left < edge.left - 3) {
            wrong.push(`runs out of its card: ${says(e)}`);
            break;
          }
        }
        if (!mover && moves(a, its, "Y")) mover = a;
        if (!movesAcross && moves(a, its, "X")) movesAcross = true;
        const isCut =
          !mover &&
          (isGlass || its.overflowY !== "visible") &&
          (box.bottom - box.height * 0.14 > edge.bottom + 1 || box.top + box.height * 0.14 < edge.top - 1);
        const isCutAcross =
          !movesAcross &&
          (isGlass || its.overflowX !== "visible") &&
          (box.right > edge.right + slack || box.left < edge.left - 3);
        if (isCut || isCutAcross) {
          wrong.push(`cut off${isCut ? "" : " at the side"}: ${says(e)}`);
          break;
        }
      }
      if (!isShort) wrong.push(...broken(own));
      // "10…" is not ten. A name may end like that, and a number never.
      else if (/^[\s\d$.,:%×+−-]+$/.test(says(e)) && e.scrollWidth > e.clientWidth + 1)
        wrong.push(`a number without its end: ${says(e)}`);
      all.push({ e, box, mover });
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
    /** How much a color hides: 0 is glass. */
    const hides = (color: string): number =>
      color === "transparent"
        ? 0
        : /^rgba\(|\/ /.test(color)
          ? Number(color.match(/([\d.]+)\)$/)?.[1] ?? 1)
          : 1;
    /** How much something hides at this height. All our grounds that fade do so from top to bottom, or from the bottom to the top. */
    const hidesAt = (e: Element, y: number): number => {
      const { backgroundColor, backgroundImage } = getComputedStyle(e);
      const solid = hides(backgroundColor);
      if (!backgroundImage.startsWith("linear-gradient(")) return solid;
      const { top: from, height } = e.getBoundingClientRect();
      const part = (y - from) / height;
      const at = /to top/.test(backgroundImage) ? 1 - part : part;
      const stops = [...backgroundImage.matchAll(/(rgba?\([^)]*\))(?: ([\d.]+)(px|%))?/g)].map(
        ([, color, n, unit], i, l) => ({
          at: n ? Number(n) / (unit === "px" ? height : 100) : i / (l.length - 1),
          hides: hides(color as string),
        }),
      );
      const next = stops.findIndex((s) => s.at >= at);
      const b = stops.at(next);
      const a = next > 0 ? stops[next - 1] : b;
      if (!a || !b) return solid;
      const strength = a === b ? a.hides : a.hides + ((b.hides - a.hides) * (at - a.at)) / (b.at - a.at);
      return Math.max(solid, strength);
    };
    // What lets a finger through hides words all the same.
    const touch = document.createElement("style");
    touch.textContent = ":not(#stronger) { pointer-events: auto !important }";
    document.head.append(touch);
    for (const w of all) {
      // Two shops in one street, and the map can be made larger.
      if (w.e.closest("[data-testid=pin]")) continue;
      const x = (w.box.left + w.box.right) / 2;
      for (const y of [topOf(w) + 1, endOf(w) - 1]) {
        if (x < 0 || x > innerWidth || y < 0 || y > innerHeight) continue;
        const over = document.elementsFromPoint(x, y);
        const own = over.findIndex((e) => e === w.e || e.contains(w.e) || w.e.contains(e));
        const by = over.slice(0, Math.max(0, own)).find(
          (e) =>
            // A message goes away by itself, and the line that rings with a tap.
            !e.closest("[role=status], [role=alert]") &&
            hidesAt(e, y) > 0.15 &&
            e.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        );
        if (!by) continue;
        const m = w.mover;
        const its = m?.getBoundingClientRect();
        const middle = its ? (Math.max(0, its.top) + Math.min(innerHeight, its.bottom)) / 2 : 0;
        const comesOut =
          m && (y < middle ? m.scrollTop > 1 : m.scrollTop + m.clientHeight < m.scrollHeight - 1);
        if (comesOut) continue;
        wrong.push(`under something: ${says(w.e)}`);
        break;
      }
    }
    touch.remove();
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
