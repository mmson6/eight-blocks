import { speaksUntil } from "../../business/connected";
import type { SoldWhat } from "../../business/facts";
import { type FileOrder, type NameMeans, nameKey } from "../../business/sales-file";
import { atLocal } from "../../shared/local-time";
import { cents } from "../../shared/money";
import type { PlainDate } from "../../shared/plain-date";
import type { ConnectedPlace, Connection } from "./connection-book";
import type { BroughtOrder } from "./desk";
import type { OpenNumbers } from "./open";

/** An order from a file or from a connected store, once every name in it means something. Null: nothing in it counts. */
export function broughtOrder(
  order: FileOrder,
  means: ReadonlyMap<string, NameMeans>,
  o: { readonly timeZone: string; readonly today: PlainDate; readonly people: boolean },
): BroughtOrder | null {
  if (order.on > o.today) return null;
  const lines = order.lines.flatMap((l) => {
    const what = means.get(nameKey(l.name));
    if (!what || what.as === "leave_out") return [];
    return [
      {
        coffeeId: what.as === "coffee" ? what.coffeeId : null,
        name: l.name,
        what: what.as,
        grams: what.as === "coffee" ? (what.grams ?? l.grams) : null,
        quantity: l.quantity,
        cents: l.cents,
      },
    ];
  });
  if (lines.length === 0) return null;
  return {
    id: order.id,
    // Without a time it stands at midnight, and the page about the hours leaves it out.
    at: atLocal(order.on, order.minutes ?? 0, o.timeZone),
    cents: cents(lines.reduce((n, l) => n + l.cents, 0)),
    person:
      o.people && order.email ? { email: order.email, name: order.person, mayWrite: order.mayWrite } : null,
    mailed: order.mailed,
    freePostage: order.freePostage,
    lines,
  };
}

/** A number for coffee is a number, also when none was sold. The other two only once something of them came. */
const aboutWhat = (sold: ReadonlySet<SoldWhat>): SoldWhat[] => [
  "coffee",
  ...(["drinks_and_food", "goods"] as const).filter((x) => sold.has(x)),
];

/**
 * Orders of a connected store of which every name is known. From now on the store speaks for its days until yesterday, or until the
 * day before the first order that still waits for a word. Returns how many are new.
 */
export async function bringPulled(
  at: OpenNumbers,
  c: Connection,
  place: ConnectedPlace,
  orders: readonly BroughtOrder[],
  o: {
    readonly gone?: readonly string[];
    readonly firstWaiting?: PlainDate | null;
    /** The reading goes on, so no new day is complete yet. */
    readonly more: boolean;
  },
): Promise<number> {
  const { tx, now, today, shop } = at;
  const speaker = await tx.connections.speaker(c, place, c.startsOn, now);
  const brought = await tx.connections.take(shop.id, place, speaker.fileId, orders, o.gone ?? [], now);
  const sold = new Set(orders.flatMap((x) => x.lines.map((l) => l.what)));
  await tx.connections.speaks(c, place, speaker, {
    until: o.more ? speaker.until : speaksUntil(today, speaker.from, o.firstWaiting ?? null),
    about: aboutWhat(sold),
    brought,
  });
  // Nobody has to tell us twice that the shop also pours.
  if (sold.has("drinks_and_food") && !at.desk.setting.sellsDrinks)
    await tx.numbers.setting(shop.id, { sellsDrinks: true }, now);
  return brought;
}
