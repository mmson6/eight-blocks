import * as w from "@eightblocks/words";
import { paperPage, safe } from "./html";
import { print } from "./printer";

const LETTER = { width: 8.5, height: 11 } as const;
/** For the door, for two weeks: whoever bought the bag at the counter has no address that we know. */
export const printSign = (o: {
  readonly shop: string;
  readonly coffee: string;
  readonly roastedOn: string;
  readonly text: string;
}): Promise<boolean> =>
  print({
    ...LETTER,
    html: paperPage({
      ...LETTER,
      css: "body { padding: 1in .9in; font-size: 20pt; line-height: 1.4 } h1 { font-size: 40pt; line-height: 1.1; letter-spacing: -.02em; margin: .3in 0 } p + p { margin-top: .25in }",
      body: `<p>${safe(o.shop)}</p><h1>${safe(o.coffee)}, roasted ${safe(w.monthDayYear(o.roastedOn))}</h1><p>${safe(o.text)}</p><p>Please bring the bag, or just tell us at the counter.</p>`,
    }),
  });
