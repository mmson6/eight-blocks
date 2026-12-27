import type { AgendaItem, GreenOrder, GreenOrderLine, PlannedEvent } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { paths } from "../paths";

// What the plan says about a day, in one place for the strip, the list and the green page.

const KIND = { green: "Green", tax: "Tax", cash: "Cash", roasting: "Roasting" } as const;

export interface AgendaWords {
  readonly kind: string;
  readonly title: string;
  readonly text: string;
  readonly to: string;
}
export const moreBags = (n: number): string =>
  n === 0 ? "" : `${w.count(Math.abs(n), "bag")} ${n > 0 ? "more" : "fewer"} than usual`;

export function agendaWords(i: AgendaItem, shop: string): AgendaWords {
  const to = (page: string, query: Readonly<Record<string, string | undefined>> = {}) =>
    paths.shop(shop, page, query);
  const amount = i.cents === null ? "" : `${i.isSure ? "" : "About "}${w.whole(i.cents)}`;
  const kind = KIND[i.kind];
  switch (i.what) {
    case "order":
      return {
        kind,
        title: `Order ${i.name}${i.bags ? `, ${w.count(i.bags, "bag")}` : ""}`,
        text: [i.cents === null ? "" : w.whole(i.cents), i.supplier].filter(Boolean).join(", "),
        to: to("ahead/green/order", { lot: i.lotId ?? undefined }),
      };
    case "ends":
      return {
        kind,
        title: `${i.name} runs out`,
        text: "There is no more of it",
        to: to(`ahead/green/${i.lotId}`),
      };
    case "sales_tax":
      return { kind, title: "Sales tax is due", text: amount, to: to("tax") };
    case "income_tax":
      return { kind, title: "Income tax, the next part", text: amount, to: to("tax/income") };
    case "lowest":
      return {
        kind,
        title: i.name ? `${i.name}, and your lowest day in the bank` : "Your lowest day in the bank",
        text: i.cents === null ? "" : w.whole(i.cents),
        to: to("ahead/cash"),
      };
    case "event":
      return {
        kind,
        title: i.name,
        text: moreBags(i.bags ?? 0),
        to: to("ahead/event", { id: i.eventId ?? undefined }),
      };
    case "cost":
      return { kind, title: i.name, text: amount, to: to("costs/regular") };
  }
}

/** "Sun, May 9", "every Sunday until Oct 31", "every year on May 9" */
export function eventWhen(e: Pick<PlannedEvent, "from" | "until" | "again">, today: string): string {
  const until = e.until && e.until !== e.from ? ` until ${w.monthDay(e.until)}` : "";
  switch (e.again) {
    case "once":
      return e.until && e.until !== e.from ? w.sentence(w.days(e.from, e.until)) : w.day(e.from, today);
    case "every_week":
      return `Every ${w.weekdayName(e.from)}${until}`;
    case "every_month":
      return `Every month on the ${w.ordinal(Number(e.from.slice(8)))}${until}`;
    case "every_year":
      return `Every year on ${w.monthDay(e.from)}`;
  }
}

/** "Guji, 3 bags" for one coffee, "Brazil 4, Sumatra 1" for several. */
export const orderShort = (lines: readonly GreenOrderLine[]): string =>
  lines.length === 1 && lines[0]
    ? `${lines[0].word}, ${w.count(lines[0].bags, "bag")}`
    : lines.map((l) => `${l.word} ${l.bags}`).join(", ");
/** "Guji, 3 bags of 66 lb", "Brazil 4 bags, Sumatra 1 bag" */
export const orderLong = (lines: readonly GreenOrderLine[]): string =>
  lines.length === 1 && lines[0]
    ? `${lines[0].word}, ${w.count(lines[0].bags, "bag")} of ${lines[0].bagLb} lb`
    : lines.map((l) => `${l.word} ${w.count(l.bags, "bag")}`).join(", ");

/** The page of an order. Coffees of one importer that go together are one order. */
export const orderPage = (shop: string, o: GreenOrder): string =>
  paths.shop(shop, "ahead/green/order", { lot: o.lines[0]?.lotId });
