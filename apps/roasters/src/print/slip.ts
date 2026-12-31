import type { WholesaleOrderPage } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { paperPage, safe } from "./html";
import { type Paper, print } from "./printer";

const LETTER = { width: 8.5, height: 11 } as const;

/** What lies on the bags for a café: what is in the delivery, and no price. */
export const slipPaper = (shop: string, o: WholesaleOrderPage): Paper => ({
  ...LETTER,
  html: paperPage({
    ...LETTER,
    css: `body { padding: .8in; font-size: 13pt; line-height: 1.45 } h1 { font-size: 26pt; letter-spacing: -.02em; line-height: 1.15 } table { width: 100%; border-collapse: collapse; margin-top: .35in }
td, th { text-align: left; padding: .12in 0; border-top: 1px solid #000 } td:last-child, th:last-child { text-align: right } .soft { color: #444 }`,
    body: `<p class="soft">Packing slip</p><h1>${safe(o.company.name)}</h1>
<p>${[
      o.shipTo.recipient === o.company.name ? null : o.shipTo.recipient,
      o.shipTo.street,
      o.shipTo.unit,
      `${o.shipTo.city}, ${o.shipTo.region} ${o.shipTo.postalCode}`,
    ]
      .filter((x): x is string => Boolean(x))
      .map(safe)
      .join("<br>")}</p>
<table><tr><th>Coffee</th><th>Bags of 5 lb</th></tr>${o.lines
      .map((l) => `<tr><td>${safe(l.name)}</td><td>${l.bags}</td></tr>`)
      .join("")}</table>
<p style="margin-top:.35in">${safe(w.sentence(w.grind(o.grind)))}. ${o.roastOn ? `Roasted ${safe(w.longDay(o.roastOn))}.` : ""}</p>
<p class="soft">${safe(o.number)}. From ${safe(shop)}.</p>`,
  }),
});
export const printSlip = (shop: string, o: WholesaleOrderPage): Promise<boolean> => print(slipPaper(shop, o));
