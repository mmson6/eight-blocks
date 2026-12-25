import { type Cents, cents, shareOut } from "../shared/money";
import { addDays, mondayOf, type PlainDate } from "../shared/plain-date";
import { amountOf, columnNamed, gramsOf, type Sheet, whenOf } from "../shared/sheet";
import type { SoldWhat } from "./facts";

// Orders from a shop's own store or register (Web 18.7). Every store writes its file in its own way, so a file is read
// by the names of its columns, and an owner can say what a column means. Nothing here touches the database.

export const SALES_COLUMNS = {
  order: [
    "order id",
    "order number",
    "order no.",
    "order no",
    "order #",
    "order",
    "transaction id",
    "receipt number",
    "receipt no.",
    "sale id",
    "invoice",
  ],
  date: [
    "created at",
    "date created",
    "order date",
    "paid at",
    "date",
    "sold on",
    "transaction date",
    "date & time",
    "day",
  ],
  time: ["time"],
  item: ["lineitem name", "item name", "item", "product name", "product", "description", "coffee"],
  variant: [
    "lineitem variant",
    "variant",
    "price point name",
    "variation",
    "variation name",
    "option",
    "size",
  ],
  category: ["category", "product type", "reporting category", "product category"],
  quantity: ["lineitem quantity", "quantity", "qty", "qty sold", "items sold", "count", "bags"],
  item_price: ["lineitem price", "item price", "unit price", "item cost", "price"],
  item_total: ["net sales", "item total", "line total", "item subtotal", "amount", "net amount"],
  subtotal: ["subtotal", "order subtotal amount", "order subtotal"],
  refunded: ["refunded amount", "amount refunded", "order refund amount", "refund"],
  status: ["financial status", "payment status", "order status", "status"],
  cancelled: ["cancelled at", "canceled at"],
  kind: ["event type", "transaction type"],
  email: ["email", "contact email", "customer email", "email (billing)", "billing email"],
  person: ["billing name", "customer name", "recipient name", "shipping name", "customer"],
  may_write: ["accepts marketing", "email marketing consent", "marketing consent", "subscribed"],
  shipping: ["shipping method", "delivery method", "shipping method title", "fulfillment type"],
  shipping_paid: ["shipping", "shipping rate", "shipping amount", "order shipping amount", "shipping cost"],
} as const satisfies Record<string, readonly string[]>;

export type SalesMeaning = keyof typeof SALES_COLUMNS;
/** What each column is used as, by its place in the sheet. */
export type SalesColumns = Readonly<Partial<Record<SalesMeaning, number>>>;
export const SALES_SOURCES = ["shopify", "square", "squarespace", "wix", "woocommerce", "csv"] as const;
export type SalesSource = (typeof SALES_SOURCES)[number];
/**
 * Without the day, the name, and any amount a line says nothing. What it brought can stand there in three ways, so the
 * question is about "the amount".
 */
export const missingSalesColumns = (columns: SalesColumns): readonly (SalesMeaning | "amount")[] => [
  ...(["date", "item"] as const).filter((m) => columns[m] === undefined),
  ...((["item_total", "item_price", "subtotal"] as const).some((m) => columns[m] !== undefined)
    ? []
    : (["amount"] as const)),
];

export function guessSource(columns: readonly string[]): SalesSource {
  const has = (name: string) => columns.some((c) => c.trim().toLowerCase() === name);
  if (has("lineitem name")) return has("order id") ? "squarespace" : "shopify";
  if (has("price point name") || (has("transaction id") && has("net sales"))) return "square";
  if (has("contact email") && has("order number")) return "wix";
  if (has("email (billing)") || has("order subtotal amount")) return "woocommerce";
  return "csv";
}

export function guessSalesColumns(columns: readonly string[]): SalesColumns {
  const taken = new Set<number>();
  const guess: Partial<Record<SalesMeaning, number>> = {};
  const take = (means: SalesMeaning, names: readonly string[]) => {
    const at = columnNamed(columns, names, taken);
    if (at < 0) return;
    guess[means] = at;
    taken.add(at);
  };
  // In a Shopify file the number of the order is called "Name".
  if (guessSource(columns) === "shopify") take("order", ["name"]);
  for (const means of Object.keys(SALES_COLUMNS) as SalesMeaning[]) {
    if (guess[means] === undefined) take(means, SALES_COLUMNS[means]);
  }
  return guess;
}

export interface FileLine {
  /** "Guji Hambela, 12 oz" */
  readonly name: string;
  readonly grams: number | null;
  readonly category: string;
  readonly quantity: number;
  readonly cents: Cents;
}
export interface FileOrder {
  readonly id: string;
  readonly on: PlainDate;
  /** Minutes after midnight. Null: the file says only the day. */
  readonly minutes: number | null;
  readonly email: string | null;
  readonly person: string | null;
  readonly mayWrite: boolean;
  readonly mailed: boolean;
  readonly freePostage: boolean;
  readonly lines: readonly FileLine[];
}
export interface FileSales {
  readonly orders: readonly FileOrder[];
  /** Lines that are no sale: cancelled, never paid, empty. */
  readonly skipped: number;
  /** Some of the days that nobody can read. */
  readonly unread: readonly string[];
  /** The days this file speaks for, so a week without a sale is a zero and not a gap. */
  readonly from: PlainDate | null;
  readonly until: PlainDate | null;
}

const NEVER_PAID = /void|cancel|fail|declin|expired|pending payment|on hold|unpaid|draft/i;
const PICKS_UP = /pick\s?-?up|local|in[- ]store|collect|dine|counter/i;
const YES = /^(yes|true|1|subscribed|y)$/i;
/** Nobody has sold anything yet: it counts on the day somebody pays with it. */
const GIFT_CARD = /gift ?card|e-?gift/i;

/**
 * The orders in a file, one by one, with what each line brought: without tax and shipping, with a discount taken off
 * all lines, and with a refund taken off the money and not off the bags. Their beans are gone.
 */
export function readSales(
  sheet: Sheet,
  columns: SalesColumns,
  o: { readonly timeZone: string; readonly sentOn: PlainDate },
): FileSales {
  type Raw = {
    id: string;
    when: { on: PlainDate; minutes: number | null } | null;
    email: string;
    person: string;
    mayWrite: boolean;
    shipping: string;
    shippingPaid: number | null;
    subtotal: number | null;
    refunded: number;
    dropped: boolean;
    isRefund: boolean;
    lines: FileLine[];
  };
  const cell = (row: readonly string[], means: SalesMeaning): string => {
    const at = columns[means];
    return at === undefined ? "" : (row[at] ?? "").trim();
  };
  const orders = new Map<string, Raw>();
  const unread = new Set<string>();
  const seen = new Map<string, number>();
  let skipped = 0;
  for (const row of sheet.rows) {
    if (row.every((c) => c.trim() === "")) continue;
    const name = [cell(row, "item"), cell(row, "variant")]
      .filter((x) => x !== "" && !/^(regular|default title|default)$/i.test(x))
      .join(", ");
    const quantity = Math.round(amountOf(cell(row, "quantity")) ?? 100) / 100;
    const price = amountOf(cell(row, "item_price"));
    const total = amountOf(cell(row, "item_total"));
    const isRefund = /refund|return/i.test(cell(row, "kind")) || (quantity < 0 && (total ?? 0) <= 0);
    const written = cell(row, "date");
    const when = written === "" ? null : whenOf(written, cell(row, "time"), o.timeZone);
    if (written !== "" && !when) unread.add(written.slice(0, 40));

    let id = cell(row, "order");
    if (id === "") {
      // No number: the same line on the same day is the same sale, also in the next file.
      const same = `${written} ${cell(row, "time")} ${name} ${quantity} ${total ?? price ?? ""}`;
      const n = (seen.get(same) ?? 0) + 1;
      seen.set(same, n);
      id = `${same} ${n}`.replace(/\s+/g, " ").trim().slice(0, 180);
    }
    if (isRefund) id = `${id} refund`;
    const before = orders.get(id);
    const order: Raw = before ?? {
      id,
      when: null,
      email: "",
      person: "",
      mayWrite: false,
      shipping: "",
      shippingPaid: null,
      subtotal: null,
      refunded: 0,
      dropped: false,
      isRefund,
      lines: [],
    };
    orders.set(id, order);
    order.when ??= when;
    order.email ||= cell(row, "email").toLowerCase();
    order.person ||= cell(row, "person");
    order.mayWrite ||= YES.test(cell(row, "may_write"));
    order.shipping ||= cell(row, "shipping");
    order.shippingPaid ??= amountOf(cell(row, "shipping_paid"));
    order.subtotal ??= amountOf(cell(row, "subtotal"));
    order.refunded ||= Math.abs(amountOf(cell(row, "refunded")) ?? 0);
    order.dropped ||= NEVER_PAID.test(cell(row, "status")) || cell(row, "cancelled") !== "";
    if (name === "" || quantity === 0 || GIFT_CARD.test(name)) {
      if (!before) skipped++;
      continue;
    }
    const whole = Math.max(1, Math.round(Math.abs(quantity)));
    order.lines.push({
      name,
      grams: gramsOf(cell(row, "variant")) ?? gramsOf(name),
      category: cell(row, "category"),
      quantity: quantity < 0 || isRefund ? -whole : whole,
      cents: cents(total ?? Math.round((price ?? 0) * quantity)),
    });
  }

  const good: FileOrder[] = [];
  for (const r of orders.values()) {
    if (r.dropped || !r.when || r.lines.length === 0) {
      skipped++;
      continue;
    }
    const listed = r.lines.reduce((n, l) => n + l.cents, 0);
    // The subtotal knows the discount. Nothing goes back that was never paid.
    const sold = r.subtotal !== null && r.subtotal >= 0 && !r.isRefund ? r.subtotal : listed;
    const left = r.isRefund ? listed : Math.max(0, sold - Math.min(sold, r.refunded));
    const parts =
      left === listed || listed <= 0
        ? r.lines.map((l) => l.cents)
        : shareOut(
            cents(left),
            r.lines.map((l) => Math.max(0, l.cents)),
          );
    good.push({
      id: r.id.slice(0, 200),
      on: r.when.on,
      minutes: r.when.minutes,
      email: /^\S+@\S+\.\S+$/.test(r.email) ? r.email : null,
      person: r.person === "" ? null : r.person.slice(0, 120),
      mayWrite: r.mayWrite,
      mailed: r.shipping !== "" && !PICKS_UP.test(r.shipping),
      freePostage: r.shipping !== "" && !PICKS_UP.test(r.shipping) && r.shippingPaid === 0,
      lines: r.lines.map((l, i) => ({ ...l, cents: cents(parts[i] ?? 0) })),
    });
  }
  good.sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : (a.minutes ?? 0) - (b.minutes ?? 0)));
  const first = good[0]?.on ?? null;
  const last = good.at(-1)?.on ?? null;
  const yesterday = addDays(o.sentOn, -1);
  const end = last === null ? null : addDays(mondayOf(last), 6);
  return {
    orders: good,
    skipped,
    unread: [...unread].slice(0, 3),
    from: first === null ? null : mondayOf(first),
    until:
      end === null || last === null ? null : end <= yesterday ? end : last > yesterday ? last : yesterday,
  };
}

/** What a name in a file is for us. */
export type NameMeans =
  | { readonly as: "coffee"; readonly coffeeId: string | null; readonly grams: number | null }
  | { readonly as: Exclude<SoldWhat, "coffee"> }
  | { readonly as: "leave_out" };

export interface KnownCoffee {
  readonly id: string;
  readonly name: string;
  readonly sizes: readonly { readonly grams: number; readonly price: Cents }[];
}
const GOODS =
  /\b(mugs?|filters?|t-?shirts?|shirts?|totes?|grinders?|kettles?|drippers?|stickers?|hats?|caps?|tumblers?|aeropress|scales?|pins?|cups? set|posters?|books?|brewers?|chemex|v60)\b/i;
const DRINKS =
  /\b(lattes?|cappuccinos?|americanos?|cortados?|macchiatos?|mochas?|flat whites?|drip|cold brew|pour ?overs?|teas?|matcha|chai|croissants?|muffins?|cookies?|bagels?|scones?|sandwich(es)?|toast|juices?|waters?|sodas?|lemonades?|hot chocolate|shots?|bakery|pastr(y|ies)|food|drinks?|beverages?|espresso bar)\b/i;
const EMPTY = new Set(["coffee", "beans", "whole", "bean", "bag", "roast", "the", "and", "of", "a"]);
const words = (text: string): string[] =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\d+(\.\d+)?\s*-?\s*(ounces?|oz|pounds?|lbs?|grams?|gr|g|kilos?|kg)\b/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0 && !EMPTY.has(w));

/** The same name with another weight behind it is the same coffee. */
export const nameKey = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, " ");

/** A coffee of theirs, or something else, as far as the name says it. Null: only the owner knows. */
export function meansOf(
  line: Pick<FileLine, "name" | "grams" | "category">,
  coffees: readonly KnownCoffee[],
): NameMeans | null {
  const said = words(line.name);
  let best: { coffee: KnownCoffee; hits: number; share: number } | null = null;
  let twice = false;
  for (const coffee of coffees) {
    const own = words(coffee.name);
    const hits = own.filter((w) => said.includes(w)).length;
    if (hits === 0) continue;
    // Every word of our name, or every word of theirs: "Guji" is enough for "Guji Hambela".
    if (hits < own.length && hits < said.length) continue;
    const share = hits / Math.max(own.length, said.length);
    if (!best || hits > best.hits || (hits === best.hits && share > best.share)) {
      twice = false;
      best = { coffee, hits, share };
    } else if (hits === best.hits && share === best.share) twice = true;
  }
  if (best && !twice && !DRINKS.test(line.category)) {
    const { sizes } = best.coffee;
    const near = sizes.find((s) => line.grams !== null && Math.abs(s.grams / line.grams - 1) < 0.03);
    const only = [...sizes].sort((a, b) => a.grams - b.grams)[0];
    return {
      as: "coffee",
      coffeeId: best.coffee.id,
      grams: near?.grams ?? line.grams ?? only?.grams ?? null,
    };
  }
  if (line.grams === null) {
    if (GOODS.test(line.name) || /merch|gear|equipment|retail goods/i.test(line.category))
      return { as: "goods" };
    if (DRINKS.test(line.category) || DRINKS.test(line.name)) return { as: "drinks_and_food" };
  }
  return null;
}

export interface UnknownName {
  readonly key: string;
  readonly name: string;
  readonly times: number;
  readonly cents: Cents;
  readonly grams: number | null;
}
/** Every name of a file with what it stands for: said before, found by itself, or still open. */
export function namesOf(
  sales: FileSales,
  coffees: readonly KnownCoffee[],
  said: Readonly<Record<string, NameMeans>>,
): { readonly known: ReadonlyMap<string, NameMeans>; readonly open: readonly UnknownName[] } {
  const known = new Map<string, NameMeans>();
  const open = new Map<string, UnknownName>();
  const alive = new Set(coffees.map((c) => c.id));
  for (const line of sales.orders.flatMap((o) => o.lines)) {
    const key = nameKey(line.name);
    if (known.has(key)) continue;
    const before = said[key];
    const isGone = before?.as === "coffee" && before.coffeeId !== null && !alive.has(before.coffeeId);
    const means = before && !isGone ? before : meansOf(line, coffees);
    if (means) {
      known.set(key, means);
      continue;
    }
    const row = open.get(key);
    open.set(key, {
      key,
      name: line.name,
      times: (row?.times ?? 0) + Math.abs(line.quantity),
      cents: cents((row?.cents ?? 0) + line.cents),
      grams: line.grams,
    });
  }
  return { known, open: [...open.values()].sort((a, b) => b.cents - a.cents) };
}
