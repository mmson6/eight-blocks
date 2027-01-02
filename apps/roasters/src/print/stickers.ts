import type { Sticker } from "@eightblocks/contracts";
import { fieldOf } from "@eightblocks/phone/look/colors";
import * as w from "@eightblocks/words";
import { paperPage, safe } from "./html";
import { type Paper, print } from "./printer";

// Stickers for the bags of a roast (roasters 4.9), the same as on the website: 2 by 4 inches, from a label printer or ten on a letter sheet.

export type StickerPaper = "roll" | "sheet";
export const ON_A_SHEET = 10;

/** On the bag of an order the name is the largest word: that is what somebody looks for on the shelf. */
export interface OneSticker {
  readonly sticker: Sticker;
  readonly color: string;
}
/** A bag that nobody has ordered here: what it is, and from when. */
export interface OwnSticker {
  readonly coffee: string;
  readonly size: string;
  readonly roastedOn: string | null;
  readonly best: { readonly from: string; readonly until: string } | null;
  readonly color: string;
}

const named = ({ sticker: s, color }: OneSticker, shop: string, address: string | null): string => {
  // A long name gets smaller letters, and never a second line that would push the rest off the paper.
  const size = s.called.length > 22 ? 17 : s.called.length > 14 ? 22 : 30;
  return `<div class="s" style="--c:${fieldOf(color).field}"><div class="r"><b class="n" style="font-size:${size}pt">${safe(s.called)}</b>${s.of > 1 ? `<b class="o">${s.n} of ${s.of}</b>` : ""}</div>
${s.typedName ? `<div class="t">${safe(s.typedName)}</div>` : ""}<div><div class="k">${safe(s.coffee)}${s.decaf && !/decaf/i.test(s.coffee) ? ", decaf" : ""}</div>
<div class="g">${safe(w.bothWeights(s.size))}, <b>${safe(w.grind(s.grind))}</b></div>
<div>${s.roastedOn ? `Roasted ${w.monthDayYear(s.roastedOn)}` : ""}${s.best ? `. Best ${w.days(s.best.from, s.best.until)}` : ""}</div>
${s.ingredients ? `<div class="i">Ingredients: ${safe(s.ingredients)}</div>` : ""}${s.allergens ? `<div class="i">Contains: ${safe(s.allergens)}</div>` : ""}</div>
<div class="r e"><span>${s.get === "pickup" ? "Paid" : "By mail"}${s.gift ? ", a gift" : ""}${address ? `. ${safe(shop)}, ${safe(address)}` : ""}</span><span class="${s.sameName ? "o" : ""}">${safe(s.number)}</span></div></div>`;
};
const dated = (s: OwnSticker, shop: string, address: string | null): string =>
  `<div class="s" style="--c:${fieldOf(s.color).field}"><div class="r"><b class="n" style="font-size:19pt">${safe(s.coffee)}</b></div>
<div><div class="g">${safe(s.size)}</div><div>${s.roastedOn ? `Roasted ${w.monthDayYear(s.roastedOn)}` : ""}${s.best ? `. Best ${w.days(s.best.from, s.best.until)}` : ""}</div></div>
<div class="r e"><span>${safe(address ? `${shop}, ${address}` : shop)}</span></div></div>`;

const CSS = `.s { position: relative; width: 4in; height: 2in; padding: .15in .2in; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; font-size: 9.5pt; line-height: 1.3; break-inside: avoid }
.r { display: flex; justify-content: space-between; align-items: baseline; gap: .1in } .n { line-height: 1.12; letter-spacing: -.03em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.t { font-size: 12.5pt } .k { font-size: 13pt; font-weight: 600 } .g { font-size: 11pt } .i { font-size: 7.5pt } .o { font-size: 14pt; font-weight: 700; flex: none }`;

export const stickersPaper = (o: {
  readonly shop: string;
  readonly address: string | null;
  readonly bags: readonly OneSticker[];
  readonly own: readonly OwnSticker[];
  readonly paper: StickerPaper;
  readonly used: number;
}): Paper =>
  onPaper(o, [
    ...o.bags.map((b) => named(b, o.shop, o.address)),
    ...o.own.map((b) => dated(b, o.shop, o.address)),
  ]);

/** `used`: so many labels of the last sheet are gone already. */
function onPaper(o: { readonly paper: StickerPaper; readonly used: number }, all: readonly string[]): Paper {
  if (o.paper === "roll") {
    const size = { width: 4, height: 2 };
    return {
      ...size,
      on: "stickers",
      html: paperPage({
        ...size,
        css: `${CSS} .s { break-after: page } .s:last-child { break-after: auto }`,
        body: all.join(""),
      }),
    };
  }
  const empty = Array.from({ length: o.used % ON_A_SHEET }, () => `<div class="s"></div>`);
  const places = [...empty, ...all];
  const sheets = Array.from({ length: Math.ceil(places.length / ON_A_SHEET) }, (_, i) =>
    places.slice(i * ON_A_SHEET, (i + 1) * ON_A_SHEET),
  );
  const size = { width: 8.5, height: 11 };
  return {
    ...size,
    on: "stickers",
    html: paperPage({
      ...size,
      // A letter sheet is mostly printed in color: the edge has the color of the coffee, as on every screen.
      css: `${CSS} .s:not(:empty) { padding-left: .34in } .s:not(:empty)::before { content: ""; position: absolute; left: .08in; top: .16in; bottom: .16in; width: .12in; border-radius: .06in; background: var(--c) }
.p { display: grid; grid-template-columns: 4in 4in; column-gap: .19in; padding: .5in .155in; height: 11in; align-content: start; break-after: page } .p:last-child { break-after: auto }`,
      body: sheets.map((some) => `<div class="p">${some.join("")}</div>`).join(""),
    }),
  };
}
export const printStickers = ({
  isByItself = false,
  ...o
}: Parameters<typeof stickersPaper>[0] & { readonly isByItself?: boolean }): Promise<boolean> =>
  print({ ...stickersPaper(o), isByItself });

const TRY = `<div class="s" style="--c:#2F6FB5"><div class="r"><b class="n" style="font-size:30pt">Dana K.</b></div>
<div><div class="k">Only to try it</div><div class="g">If all four edges are on the label, it fits.</div></div>
<div class="r e"><span>SHOP</span><span>EB-0000</span></div></div>`;
/** One label, to see whether the printer and its paper fit. It takes the first place of a sheet. */
export const printTestSticker = (o: {
  readonly shop: string;
  readonly paper: StickerPaper;
}): Promise<boolean> => print(onPaper({ paper: o.paper, used: 0 }, [TRY.replace("SHOP", safe(o.shop))]));
