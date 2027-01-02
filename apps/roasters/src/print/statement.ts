import * as w from "@eightblocks/words";
import { type Statement, sumsOf } from "../numbers/statement";
import { paperPage, safe } from "./html";
import { print } from "./printer";

const LETTER = { width: 8.5, height: 11 } as const;
/** A payout on paper. The window for printing saves it as a PDF, too, and sends that to the accountant. */
export const printStatement = ({
  statement: s,
  shop,
}: {
  readonly statement: Statement;
  readonly shop: string;
}): Promise<boolean> => {
  const line = (cells: readonly string[], tag = "td") =>
    `<tr>${cells.map((x) => `<${tag}>${safe(x)}</${tag}>`).join("")}</tr>`;
  return print({
    ...LETTER,
    html: paperPage({
      ...LETTER,
      css: "body { padding: .8in; font-size: 11pt; line-height: 1.45 } h1 { font-size: 22pt; margin: 0 0 .05in } table { width: 100%; border-collapse: collapse; margin-top: .3in } td, th { text-align: left; padding: .06in .1in .06in 0; border-bottom: 1px solid #ccc } td:last-child, th:last-child { text-align: right; padding-right: 0 } tr { break-inside: avoid }",
      body: `<h1>${safe(shop)}</h1><p>Payout of ${safe(w.longDay(s.payout.arrivesOn))}, for ${safe(w.monthDayYear(s.payout.from))} to ${safe(w.monthDayYear(s.payout.until))}${s.bankLast4 ? `. Bank account ending ${safe(s.bankLast4)}` : ""}</p>
<table>${sumsOf(s)
        .map((x) => line([x.name, x.amount]))
        .join("")}</table>
<table>${line(["Order", "Day", "Coffee", "To you"], "th")}${s.orders.map((o) => line([o.number, w.monthDay(o.on), o.coffee, w.usd(o.cents)])).join("")}</table>`,
    }),
  });
};
