import { type Cents, cents } from "../shared/money";
import { addDays, addMonths, daysBetween, mondayOf, type PlainDate } from "../shared/plain-date";
import { averageOf, type Book } from "./book";
import { type CashItem, type CashPlan, cashPlan } from "./cash";
import type { CostKind } from "./costs";
import type { RegularCost } from "./kept";
import { cashShare, type GreenOrder, type Outlook } from "./outlook";

// Will the money in the bank be enough on every day (Web 16.11)? What is due by itself is sure. What customers will
// buy is a guess, and the page says so.

export type BankKind =
  | "payout"
  | "own_sales"
  | "wholesale"
  | "regular"
  | "own_pay"
  | "green"
  | "packaging"
  | "sales_tax"
  | "income_tax"
  | "planned";
export interface BankItem extends CashItem {
  readonly kind: BankKind;
}

export interface RegularDue {
  readonly name: string;
  readonly kind: CostKind;
  readonly amountCents: Cents;
  readonly every: RegularCost["every"];
  readonly nextOn: PlainDate;
  readonly endsOn: PlainDate | null;
  /** The bill is another one each month, so the amount is a guess. */
  readonly varies: boolean;
}
export type PayWhen = "on_order" | "on_arrival" | "net_15" | "net_30";
export interface BankInput {
  readonly balance: { readonly on: PlainDate; readonly cents: Cents };
  readonly floor: Cents;
  readonly until: PlainDate;
  /** From us, already on their way. */
  readonly payouts: readonly { readonly on: PlainDate; readonly cents: Cents }[];
  readonly regular: readonly RegularDue[];
  /** Typed for a day to come, or green that is ordered and paid when it arrives. */
  readonly planned: readonly {
    readonly on: PlainDate;
    readonly name: string;
    readonly cents: Cents;
    readonly kind: "planned" | "green";
  }[];
  readonly orders: readonly (GreenOrder & { readonly what: string; readonly payWhen: PayWhen })[];
  readonly taxes: readonly {
    readonly on: PlainDate;
    readonly name: string;
    readonly cents: Cents;
    readonly kind: "sales_tax" | "income_tax";
    readonly sure: boolean;
  }[];
  /** Bills of cafés and offices that order here, on the day the money is likely to come. */
  readonly bills?: readonly { readonly on: PlainDate; readonly name: string; readonly cents: Cents }[];
  /** Earlier bills for bags and labels, oldest first. */
  readonly packaging: readonly { readonly on: PlainDate; readonly cents: Cents }[];
}

const STEP: Readonly<Record<RegularCost["every"], (day: PlainDate, n: number) => PlainDate>> = {
  week: (d, n) => addDays(d, 7 * n),
  month: (d, n) => addMonths(d, n),
  quarter: (d, n) => addMonths(d, 3 * n),
  year: (d, n) => addMonths(d, 12 * n),
};
/** Every day on which a regular cost is due. "The 31st" stays the last day of a shorter month. */
export function dueDays(
  cost: Pick<RegularDue, "every" | "nextOn" | "endsOn">,
  from: PlainDate,
  until: PlainDate,
): PlainDate[] {
  const days: PlainDate[] = [];
  for (let n = 0; n < 2000; n++) {
    const day = STEP[cost.every](cost.nextOn, n);
    if (day > until || (cost.endsOn !== null && day > cost.endsOn)) break;
    if (day >= from) days.push(day);
  }
  return days;
}

/** On which day green is paid. */
export const paidOn = (order: Pick<GreenOrder, "by" | "arrives">, when: PayWhen): PlainDate =>
  when === "on_order"
    ? order.by
    : addDays(order.arrives, when === "net_15" ? 15 : when === "net_30" ? 30 : 0);

/** What an invoice for a café waits for. */
const CAFE_PAYS_AFTER_DAYS = 14;

/** What cafés that order here got in this week. Their bills are known one by one. */
const orderedHere = (book: Book, monday: PlainDate): number =>
  book.facts.sold.reduce(
    (n, r) => n + (r.fromHere && r.on >= monday && r.on < addDays(monday, 7) ? r.cents : 0),
    0,
  );

/** Everything that comes in and goes out, day by day, from the morning on which the balance was typed. */
export function bankItems(book: Book, outlook: Outlook | null, input: BankInput): BankItem[] {
  const { on: start } = input.balance;
  const { until } = input;
  const items: BankItem[] = [];
  const add = (item: BankItem) => {
    if (item.on >= start && item.on <= until && item.cents !== 0) items.push(item);
  };

  for (const p of input.payouts) add({ ...p, label: "Eight Blocks payout", sure: true, kind: "payout" });
  for (const b of input.bills ?? [])
    add({ on: b.on, cents: b.cents, label: b.name, sure: true, kind: "wholesale" });

  const recent = book.completeWeeks(8);
  const usual = recent.length === 0 ? 0 : recent.reduce((n, w) => n + w.retailBags, 0) / recent.length;
  const more = (monday: PlainDate): number => {
    const i = outlook?.mondays.indexOf(monday) ?? -1;
    const point = i < 0 ? outlook?.points.at(-1) : outlook?.points[i];
    return point && usual > 0 ? point.expected / usual : 1;
  };
  const of = (place: "counter" | "website" | "wholesale" | "eightblocks") =>
    averageOf(recent, (w) => {
      const p = w.places.find((x) => x.place === place);
      return p ? p.sales - p.fees - p.postage : 0;
    });
  const own = of("counter") + of("website");
  const { weekend } = cashShare(book);
  const cafes = of("wholesale");
  const here = of("eightblocks");
  // Nothing before the last payout that is on its way: that one brings those orders.
  const lastPayout = input.payouts.reduce<PlainDate | null>(
    (a, p) => (a === null || p.on > a ? p.on : a),
    null,
  );
  for (let monday = mondayOf(start); monday <= until; monday = addDays(monday, 7)) {
    const thursday = addDays(monday, 3);
    const friday = addDays(monday, 4);
    if (own > 0) {
      const label = "Counter and website";
      if (monday > start) {
        const sales = Math.round(own * weekend * more(addDays(monday, -7)));
        add({ on: monday, cents: cents(sales), label: `${label}, weekend`, sure: false, kind: "own_sales" });
      }
      if (thursday > start) {
        const sales = Math.round(own * (1 - weekend) * more(monday));
        add({
          on: thursday,
          cents: cents(sales),
          label: `${label}, midweek`,
          sure: false,
          kind: "own_sales",
        });
      }
    }
    if (thursday > start) {
      const delivered = addDays(monday, -CAFE_PAYS_AFTER_DAYS);
      const known = delivered <= book.lastWeek;
      const sales = known
        ? (book.week(delivered).places.find((p) => p.place === "wholesale")?.sales ?? 0) -
          orderedHere(book, delivered)
        : cafes;
      add({
        on: thursday,
        cents: cents(sales),
        label: known ? "Wholesale invoices, sent" : "Wholesale invoices, expected",
        sure: known,
        kind: "wholesale",
      });
    }
    if (here > 0 && friday > start && (lastPayout === null || friday > lastPayout)) {
      add({ on: friday, cents: here, label: "Eight Blocks payout", sure: false, kind: "payout" });
    }
  }

  for (const r of input.regular) {
    for (const on of dueDays(r, start, until)) {
      add({
        on,
        cents: cents(-r.amountCents),
        label: r.name,
        sure: !r.varies,
        kind: r.kind === "owner_pay" ? "own_pay" : "regular",
      });
    }
  }
  for (const p of input.planned) {
    add({ on: p.on, cents: cents(-p.cents), label: p.name, sure: true, kind: p.kind });
  }
  for (const o of input.orders) {
    add({
      on: paidOn(o, o.payWhen),
      cents: cents(-o.cents),
      label: `Green: ${o.what}`,
      sure: false,
      kind: "green",
    });
  }
  for (const t of input.taxes) {
    add({ on: t.on, cents: cents(-t.cents), label: t.name, sure: t.sure, kind: t.kind });
  }

  // Bags and labels come back at their own pace. Two bills say how often.
  const bills = input.packaging.slice(-5);
  const first = bills[0];
  const last = bills.at(-1);
  if (first && last && bills.length > 1) {
    const gap = Math.max(14, Math.round(daysBetween(first.on, last.on) / (bills.length - 1)));
    for (let on = addDays(last.on, gap); on <= until; on = addDays(on, gap)) {
      add({ on, cents: cents(-last.cents), label: "Bags and labels", sure: false, kind: "packaging" });
    }
  }
  return items.sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : b.cents - a.cents));
}

export interface Bank {
  readonly items: readonly BankItem[];
  readonly plan: CashPlan;
  /** One order of green that is paid when it arrives, and what that does to the lowest day. */
  readonly easier: {
    readonly order: GreenOrder & { readonly what: string };
    readonly paidOn: PlainDate;
    readonly items: readonly BankItem[];
    readonly plan: CashPlan;
  } | null;
}
/** The plan, and the one change that helps the most. A tight day without a green order before it has none. */
export function bankPlan(book: Book, outlook: Outlook | null, input: BankInput): Bank {
  const items = bankItems(book, outlook, input);
  const plan = cashPlan(
    { on: input.balance.on, balance: input.balance.cents },
    items,
    input.until,
    input.floor,
  );
  if (plan.underFloorOn === null) return { items, plan, easier: null };
  let easier: Bank["easier"] = null;
  for (const order of input.orders) {
    if (order.payWhen !== "on_order" || order.by > plan.lowest.on) continue;
    const later = bankItems(book, outlook, {
      ...input,
      orders: input.orders.map((o) => (o === order ? { ...o, payWhen: "on_arrival" as const } : o)),
    });
    const then = cashPlan(
      { on: input.balance.on, balance: input.balance.cents },
      later,
      input.until,
      input.floor,
    );
    // Worth a call to the importer only when it helps by a real amount.
    if (then.lowest.balance - plan.lowest.balance < 20_000) continue;
    if (easier === null || then.lowest.balance > easier.plan.lowest.balance) {
      easier = { order, paidOn: paidOn(order, "on_arrival"), items: later, plan: then };
    }
  }
  return { items, plan, easier };
}

/** The lowest balance of a week, for the ten weeks on one page (Web 16.1). Null: the plan does not reach that far. */
export function lowestIn(plan: CashPlan, monday: PlainDate): Cents | null {
  const days = plan.days.filter((d) => mondayOf(d.on) === monday);
  return days.length === 0 ? null : days.reduce((low, d) => (d.balance < low.balance ? d : low)).balance;
}
