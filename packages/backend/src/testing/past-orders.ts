import { customerAt, type DB } from "@eightblocks/adapters";
import { addDays, atLocal, type PlainDate, plainDate } from "@eightblocks/core";
import type { Kysely } from "kysely";
import { PRICES, type SampleKey, type SampleSize } from "./sales";

// What Blue Door sold on Eight Blocks since February 2027: forty-nine orders, all picked up or in the mail by April 11.
// The last week is the one of the designs, name by name.

const ZONE = "America/Chicago";
type Kind = "own" | "new" | "again";
/** Day it was handed over, who, what brought them, bags, and whether it went by mail. */
type Past = readonly [on: string, who: string, kind: Kind, bags: string, mail?: true];

const PAST: readonly Past[] = [
  ["2027-02-05", "Marcus Tate", "own", "house"],
  ["2027-02-10", "Ana Varga", "own", "house"],
  ["2027-02-12", "Mei Chen", "own", "guji"],
  ["2027-02-17", "Marcus Tate", "own", "house"],
  ["2027-02-19", "Hana Lowe", "own", "guji"],
  ["2027-02-20", "Leo Marsh", "own", "guji"],
  ["2027-02-24", "Dee Parker", "own", "guji"],
  ["2027-02-26", "Ruth Avery", "own", "house rwanda"],
  ["2027-02-27", "Kim Holt", "own", "house"],
  ["2027-03-03", "Marcus Tate", "own", "house"],
  ["2027-03-05", "Leo Marsh", "own", "brazil"],
  ["2027-03-06", "Mei Chen", "own", "guji decafp"],
  ["2027-03-06", "Nils Arden", "new", "guji"],
  ["2027-03-10", "Hana Lowe", "own", "guji"],
  ["2027-03-12", "Ana Varga", "own", "house"],
  ["2027-03-13", "Ines Kemp", "new", "guji", true],
  ["2027-03-13", "Nils Arden", "again", "house rwanda"],
  ["2027-03-17", "Marcus Tate", "own", "house"],
  ["2027-03-19", "Leo Marsh", "own", "brazil guji"],
  ["2027-03-19", "Vera Dunn", "new", "house"],
  ["2027-03-20", "Nils Arden", "again", "guji"],
  ["2027-03-21", "Ruth Avery", "own", "marcala"],
  ["2027-03-24", "Hana Lowe", "own", "guji"],
  ["2027-03-24", "Tomás Grant", "new", "guji"],
  ["2027-03-26", "Mei Chen", "own", "house"],
  ["2027-03-26", "Nils Arden", "again", "rwanda"],
  ["2027-03-27", "Ana Varga", "own", "house"],
  ["2027-03-27", "Dee Parker", "own", "guji"],
  ["2027-03-28", "Ines Kemp", "again", "brazil guji"],
  ["2027-03-31", "Marcus Tate", "own", "house"],
  ["2027-03-31", "Leo Marsh", "own", "brazil brazil"],
  ["2027-04-01", "Sam Rivera", "new", "guji", true],
  ["2027-04-01", "Chris Wynn", "new", "house"],
  ["2027-04-02", "Tomás Grant", "again", "guji"],
  ["2027-04-02", "Dee Parker", "own", "guji"],
  ["2027-04-03", "Ruth Avery", "own", "guji"],
  ["2027-04-03", "Vera Dunn", "again", "guji rwanda"],
  ["2027-04-04", "Kim Holt", "own", "house"],
  ["2027-04-06", "Marcus Tate", "own", "house"],
  ["2027-04-06", "Priya Shah", "new", "rwanda"],
  ["2027-04-06", "Leo Marsh", "own", "brazil brazil"],
  ["2027-04-06", "Sam Rivera", "again", "guji", true],
  ["2027-04-08", "Jo Barnes", "new", "marcala"],
  ["2027-04-08", "Chris Wynn", "again", "decafp"],
  ["2027-04-08", "Hana Lowe", "own", "guji guji", true],
  ["2027-04-08", "Omar Farah", "new", "house", true],
  ["2027-04-10", "Ana Varga", "own", "house:lb2"],
  ["2027-04-10", "Ruth Avery", "own", "brazil"],
  ["2027-04-10", "Tomás Grant", "again", "rwanda"],
  ["2027-04-10", "Mei Chen", "own", "house house"],
];

/** "Would you buy it again?", asked once, a week after the first bag. Under five people nobody sees anything. */
const TASTE = {
  house: { again: 6, not: ["too_dark", "too_dark"] },
  guji: { again: 8, not: ["too_light", "too_sour"] },
} as const;

interface Shop {
  readonly id: string;
  readonly coffees: Readonly<
    Record<string, { readonly id: string; readonly sizes: Readonly<Record<string, string>> }>
  >;
}
const NAME: Readonly<Record<SampleKey, string>> = {
  house: "House Espresso",
  brazil: "Brazil Cerrado",
  guji: "Ethiopia Guji Hambela",
  marcala: "Honduras Marcala",
  rwanda: "Rwanda Nyamasheke",
  decafp: "Decaf Peru Cajamarca",
};

export async function writePastOrders(db: Kysely<DB>, shop: Shop): Promise<void> {
  const answered = { house: new Set<string>(), guji: new Set<string>() };
  for (const [i, [on, who, kind, bags, mail]] of PAST.entries()) {
    const lines = new Map<string, { key: SampleKey; size: SampleSize; quantity: number; price: number }>();
    for (const bag of bags.split(" ")) {
      const [key = "house", size = "oz12"] = bag.split(":") as [SampleKey, SampleSize?];
      const before = lines.get(bag);
      lines.set(bag, {
        key,
        size,
        quantity: (before?.quantity ?? 0) + 1,
        price: PRICES[key][size] * 100,
      });
    }
    const coffee = [...lines.values()].reduce((n, l) => n + l.quantity * l.price, 0);
    const discount = kind === "new" ? 300 : 0;
    const shipping = mail ? 550 : 0;
    const tax = Math.round(coffee * 0.015);
    const total = coffee - discount + shipping + tax;
    const bps = kind === "new" ? 2000 : kind === "again" ? 1000 : 0;
    const fee = Math.round((coffee * bps) / 10_000);
    const card = Math.round(total * 0.029) + 30;
    const handed = atLocal(on as PlainDate, 660 + (i % 5) * 20, ZONE);
    const paid = atLocal(addDays(plainDate(on), -2), 1100, ZONE);
    const checkout = await db
      .insertInto("checkout")
      .values({
        customer_id: customerAt(
          `${who
            .toLowerCase()
            .normalize("NFD")
            .replace(/[^a-z ]/g, "")
            .replace(" ", ".")}@mail.example`,
        ),
        status: "paid",
        total_cents: total,
        created_at: paid,
        paid_at: paid,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const order = await db
      .insertInto("orders")
      .values({
        checkout_id: checkout.id,
        roastery_id: shop.id,
        number: `EB-${String(800 + i * 3 + (i % 2)).padStart(4, "0")}`,
        fulfillment: mail ? "shipping" : "pickup",
        pickup_name: mail ? null : who,
        ship_to: mail
          ? JSON.stringify({
              recipient: who,
              street: "1800 W Division St",
              unit: null,
              city: "Chicago",
              region: "IL",
              postalCode: "60622",
            })
          : null,
        subtotal_cents: coffee,
        shipping_cents: shipping,
        tax_cents: tax,
        tax_rate_bps: 150,
        discount_cents: discount,
        total_cents: total,
        acquisition: kind === "own" ? "roastery" : "platform",
        order_seq: kind === "again" ? "repeat" : "first",
        fee_bps: bps,
        fee_cents: fee,
        fee_snapshot: "{}",
        status: "fulfilled",
        placed_at: paid,
        // On the shelf the next morning, or with the mail on its day.
        ready_at: mail ? null : new Date(paid.getTime() + 14 * 3_600_000),
        leaves_on: mail ? plainDate(on) : null,
        fulfilled_at: handed,
        created_at: paid,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    for (const l of lines.values()) {
      const label = l.size === "lb2" ? "2 lb" : "12 oz";
      const coffeeRow = shop.coffees[l.key];
      const item = await db
        .insertInto("order_item")
        .values({
          order_id: order.id,
          product_variant_id: coffeeRow?.sizes[label] ?? "",
          name_snapshot: NAME[l.key],
          size_snapshot: label,
          grind: "whole_bean",
          unit_price_cents: l.price,
          quantity: l.quantity,
          roasted_on: addDays(plainDate(on), -1),
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      const { key } = l;
      if (
        (key === "house" || key === "guji") &&
        l.size === "oz12" &&
        on < "2027-04-08" &&
        !answered[key].has(who)
      ) {
        const { again, not } = TASTE[key];
        const n = answered[key].size;
        answered[key].add(who);
        const because = n >= again ? (not[n - again] ?? null) : null;
        if (n < again || because) {
          await db
            .insertInto("taste_answer")
            .values({
              order_item_id: item.id,
              roastery_id: shop.id,
              product_id: coffeeRow?.id ?? "",
              again: n < again,
              because,
              answered_at: atLocal(addDays(plainDate(on), 7), 600, ZONE),
            })
            .execute();
        }
      }
    }
    await db
      .insertInto("order_transfer")
      .values({
        order_id: order.id,
        roastery_id: shop.id,
        amount_cents: coffee - fee - card,
        card_fee_cents: card,
        released_at: handed,
        created_at: paid,
      })
      .execute();
  }
}
