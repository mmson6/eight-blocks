import * as w from "@eightblocks/words";
import { paperPage, safe } from "./html";
import { print } from "./printer";

const LETTER = { width: 8.5, height: 11 } as const;
/** For the door, for two weeks: whoever bought the bag at the counter has no address that we know. */
export const printSign = (o: {
  readonly shop: string;
  readonly coffee: string;
  readonly roastedOn: string;
  readonly kind: "quality" | "safety";
  readonly text: string;
}): Promise<boolean> =>
  print({
    ...LETTER,
    html: paperPage({
      ...LETTER,
      css: "body { padding: 1in .9in; font-size: 20pt; line-height: 1.4 } h1 { font-size: 40pt; line-height: 1.1; letter-spacing: -.02em; margin: .3in 0 } p + p { margin-top: .25in }",
      body: `<p>${safe(o.shop)}</p><h1>${safe(o.coffee)}, roasted ${safe(w.monthDayYear(o.roastedOn))}</h1>${w
        .stopSays(o.kind, o.text)
        .map((line) => `<p>${safe(line)}</p>`)
        .join("")}<p>Please bring the bag, or just tell us at the counter.</p>`,
    }),
  });

/** For the counter: whoever has paid already does not stand in the line (8.4). The same one as on the website, /pickup/sign. */
export const printPlaceSign = (o: {
  readonly shop: string;
  readonly asksForCode: boolean;
  readonly rings: boolean;
}): Promise<boolean> =>
  print({
    ...LETTER,
    html: paperPage({
      ...LETTER,
      css: "body { padding: 1in .9in; text-align: center; font-size: 22pt; line-height: 1.4 } h1 { font-size: 78pt; line-height: 1; letter-spacing: -.03em; margin: .5in 0 .3in } .say { font-size: 40pt; font-weight: 700; line-height: 1.15; margin-bottom: .5in } .shop { margin-top: .7in; color: #5c6066 }",
      body: `<p>Eight Blocks</p><h1>Pickup</h1><p class="say">${o.asksForCode ? "Show us your code." : "Say your first name."}</p><p>You have paid already, so you do not need to stand in line.${o.rings ? " Or press “I am here” on your phone." : ""}</p><p class="shop">${safe(o.shop)}</p>`,
    }),
  });
