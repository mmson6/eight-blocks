import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { KNOWN_DAYS } from "../../shared/limits";
import { localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { askEventBy, bagsForEvent, coffeeForEvent } from "../../wholesale/bags";
import type { Member } from "../orders/shop";
import type { Tx } from "../tx";
import type { Company, NewWholesaleOrder, WholesaleAccount, WholesaleKind, WholesaleOrder } from "./book";
import { planRegular } from "./plan-regular";
import {
  companyOf,
  type OrderFacts,
  type PlannedOrder,
  planOrders,
  priced,
  roastsWithAll,
  type Supplier,
  shipToOf,
  suppliersOf,
  unpaidBill,
  type Wanted,
} from "./sheet";
import {
  endOrder,
  factsFor,
  lineFrom,
  openAccount,
  placeAsked,
  SAMPLE_GRAMS,
  tellCompany,
  tellShopAsked,
  words,
} from "./steps";

// Orders of businesses (Web 13.6, 13.11, 13.13). One order is one roaster and one roast. The first one at a roaster asks: it looks
// at who that is, and says yes or no. After that an order is an order.

export interface WholesaleDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}
/** The account at this roaster. If there is none, they ask for one now. */
export async function accountAt(
  tx: Tx,
  company: Company,
  supplier: Supplier,
  o: { readonly now: Date; readonly words?: string | null; readonly broughtBy?: "roastery" },
): Promise<WholesaleAccount> {
  const known = await tx.wholesale.account({ shopId: supplier.shop.id, companyId: company.id });
  if (known?.status === "declined" || known?.status === "closed")
    throw new Refused("not_yours", { why: known.status });
  if (known) return known;
  const wish = {
    shopId: supplier.shop.id,
    companyId: company.id,
    status: "asked" as const,
    broughtBy: o.broughtBy ?? ("eightblocks" as const),
    pays: o.broughtBy ? ("month" as const) : ("here" as const),
    payDays: null,
    rates: { ...supplier.offer.rates, firstUntil: null },
    certificateFrom: null,
    certificateKey: null,
    toldEndOf: null,
    note: null,
    askedWords: o.words ?? null,
    askedAt: o.now,
    openedAt: null,
  };
  return { id: await tx.wholesale.addAccount(wish), ...wish };
}

const newOrder = (
  p: PlannedOrder,
  o: {
    readonly company: Company;
    readonly account: WholesaleAccount;
    readonly kind: WholesaleKind;
    readonly now: Date;
    readonly by: string | null;
    readonly words?: string | null;
  },
): NewWholesaleOrder => {
  const isPlaced = o.account.status === "open" && o.kind !== "event" && o.kind !== "sample";
  return {
    accountId: o.account.id,
    shopId: p.supplier.shop.id,
    companyId: o.company.id,
    kind: o.kind,
    status: isPlaced ? "placed" : "asked",
    regularId: null,
    plannedOn: null,
    roastId: p.roast.id,
    roastOn: p.roast.roastOn,
    openUntil: p.roast.orderBy,
    getsThere: p.way,
    goesOutOn: p.goesOutOn,
    grind: o.company.grind,
    shipTo: shipToOf(o.company),
    event: null,
    words: o.words ?? null,
    lines: p.lines,
    coffee: p.coffee,
    taxBps: p.taxBps,
    tax: p.tax,
    taxFiledBy: p.supplier.shop.market.taxFiledBy,
    feeBps: p.feeBps,
    placedBy: o.by,
    placedAt: isPlaced ? o.now : null,
    createdAt: o.now,
  };
};

export function makeWholesaleOrders({ unit, clock }: WholesaleDeps) {
  /** Only who sits in this company, and only while nothing is unpaid for long. */
  async function buyer(tx: Tx, userId: string, slug: string): Promise<Company> {
    if (await tx.shopping.isOff("take_orders")) throw new Refused("closed_for_a_moment");
    const company = await companyOf(tx, userId, slug);
    const bill = await unpaidBill(tx, company.id, clock.now());
    if (bill) throw new Refused("unpaid_bill", { bill });
    return company;
  }
  async function theirs(tx: Tx, userId: string, slug: string, number: string) {
    const company = await companyOf(tx, userId, slug);
    const order = await tx.wholesale.order({ number });
    if (order?.companyId !== company.id) throw new NotFound("order");
    return { company, order };
  }
  const mine = async (tx: Tx, m: Member, number: string): Promise<WholesaleOrder> => {
    const order = await tx.wholesale.order({ number });
    if (order?.shopId !== m.shopId) throw new NotFound("order");
    return order;
  };
  const stillOpen = (order: WholesaleOrder, now: Date): boolean =>
    (order.status === "placed" || order.status === "asked") &&
    (order.openUntil === null || now < order.openUntil);

  async function supplierOf(tx: Tx, company: Company, shopId: string): Promise<Supplier> {
    const [supplier] = await suppliersOf(tx, company, shopId);
    if (!supplier) throw new Refused("shop_paused");
    return supplier;
  }

  return {
    /** "Place order" (Web 13.11): any number of roasters, one order for each. */
    place: (
      userId: string,
      slug: string,
      o: { readonly lines: readonly Wanted[]; readonly total: Cents; readonly words?: string | null },
    ): Promise<readonly { readonly number: string; readonly asks: boolean }[]> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const company = await buyer(tx, userId, slug);
        const suppliers = await suppliersOf(tx, company);
        const planned = planOrders(suppliers, o.lines, await factsFor(tx, company, suppliers, now));
        if (planned.length === 0) throw new Refused("invalid_request", { field: "lines" });
        const total = planned.reduce((n, p) => n + p.coffee + p.tax, 0);
        // The button says an amount, and that one counts.
        if (total !== o.total) throw new Refused("total_changed", { totalCents: total });
        const made: { number: string; asks: boolean }[] = [];
        for (const p of planned) {
          const account = await accountAt(tx, company, p.supplier, { now, words: words(o.words) });
          const wish = newOrder(p, {
            company,
            account,
            kind: "order",
            now,
            by: userId,
            words: words(o.words),
          });
          const { id, number } = await tx.wholesale.addOrder(wish);
          if (wish.status === "asked") await tellShopAsked(tx, id);
          made.push({ number, asks: wish.status === "asked" });
        }
        await tellCompany(tx, "business_ordered", {
          companyId: company.id,
          numbers: made.map((x) => x.number).join(" "),
        });
        return made;
      }),

    /** Until orders for its roast close, it can have more bags, fewer, or none. */
    change: (userId: string, slug: string, number: string, lines: readonly Wanted[]): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const { company, order } = await theirs(tx, userId, slug, number);
        if (!stillOpen(order, now) || order.kind === "event" || order.kind === "sample")
          throw new Refused("too_late");
        const supplier = await supplierOf(tx, company, order.shopId);
        const facts = await factsFor(tx, company, [supplier], now);
        const wanted = lines.filter((l) => l.bags > 0);
        if (wanted.length === 0) throw new Refused("invalid_request", { field: "lines" });
        const coffees = supplier.list.filter((c) => wanted.some((w) => w.rowId === c.rowId));
        const roast = roastsWithAll(coffees).find((r) => r.id === order.roastId);
        // Checks the numbers of bags, and says what is sold out.
        planOrders([supplier], wanted, facts);
        if (!roast) throw new Refused("roast_closed", { why: "other_day" });
        const bags = new Map(wanted.map((w) => [w.rowId, w.bags]));
        const p = priced(
          supplier,
          order.getsThere,
          roast,
          coffees.map((c) => ({
            ...lineFrom(c),
            // What they have ordered already keeps the price that they read.
            price: order.lines.find((l) => l.rowId === c.rowId)?.price ?? c.price,
            bags: bags.get(c.rowId) ?? 0,
          })),
          facts,
        );
        await tx.wholesale.saveOrder(order.id, {
          lines: p.lines,
          coffee: p.coffee,
          taxBps: p.taxBps,
          tax: p.tax,
        });
        await tellCompany(tx, "business_ordered", {
          companyId: company.id,
          numbers: order.number,
          changed: now.toISOString(),
        });
      }),

    /** "Cancel this order", and "Skip next" of a regular one: then the next turn is planned at once. */
    cancel: (userId: string, slug: string, number: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const { order } = await theirs(tx, userId, slug, number);
        const isOpenEvent = order.kind === "event" && order.status === "asked";
        if (!isOpenEvent && !stillOpen(order, now)) throw new Refused("too_late");
        await endOrder(tx, order, { by: "company", now });
        if (order.kind === "event" || order.kind === "sample")
          await tx.outbox.add({
            kind: "email",
            email: "wholesale_not_any_more",
            about: { orderId: order.id },
          });
        const regular = order.regularId ? await tx.wholesale.regular(order.regularId) : null;
        if (regular) await planRegular(tx, regular, now);
      }),

    /** "Free sample" (Web 13.10): one bag of one coffee, once from each roaster. */
    sample: (
      userId: string,
      slug: string,
      o: { readonly shopId: string; readonly rowId: string },
    ): Promise<string> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const company = await buyer(tx, userId, slug);
        const supplier = await supplierOf(tx, company, o.shopId);
        if (!supplier.offer.samples || supplier.account?.status === "open")
          throw new Refused("not_yours", { why: "no_samples" });
        const coffee = supplier.list.find((c) => c.rowId === o.rowId);
        const roast = coffee?.roasts[0];
        if (!coffee || !roast) throw new Refused("sold_out");
        if (!supplier.way) throw new Refused("does_not_ship_there", { shop: supplier.shop.name });
        const account = await accountAt(tx, company, supplier, { now });
        const before = await tx.wholesale.orders({ accountId: account.id });
        if (before.some((x) => x.kind === "sample")) throw new Refused("too_often", { why: "one_sample" });
        const p = priced(
          supplier,
          supplier.way,
          roast,
          [{ ...lineFrom(coffee), bags: 1, grams: SAMPLE_GRAMS, price: cents(0) }],
          await factsFor(tx, company, [supplier], now),
        );
        const { id, number } = await tx.wholesale.addOrder(
          newOrder(p, { company, account, kind: "sample", now, by: userId }),
        );
        await tellShopAsked(tx, id);
        return number;
      }),

    /** What we suggest for an event (Web 13.13), with every roaster that can bring it. */
    suggest: (
      userId: string,
      slug: string,
      /** Without a day or people there is no plan yet. */
      o: { readonly on: PlainDate | null; readonly people: number; readonly shopId?: string },
    ) =>
      unit.look(SYSTEM, async (tx) => {
        const now = clock.now();
        const company = await companyOf(tx, userId, slug);
        const suppliers = (await suppliersOf(tx, company)).filter((s) => s.way !== null && s.list.length > 0);
        const chosen = suppliers.find((s) => s.shop.id === o.shopId) ?? suppliers[0];
        if (!chosen)
          return { suppliers, chosen: null, bags: bagsForEvent(o.people), plan: null, askFrom: null };
        const facts = await factsFor(tx, company, [chosen], now);
        return {
          suppliers,
          chosen,
          bags: bagsForEvent(o.people),
          plan: o.on && o.people > 0 ? planEvent(chosen, { on: o.on, people: o.people }, facts) : null,
          askFrom: o.on ? askEventFrom(o.on) : null,
        };
      }),

    /** "Ask Blue Door." Nothing is owed before the roaster says yes. */
    askForEvent: (
      userId: string,
      slug: string,
      o: { readonly on: PlainDate; readonly people: number; readonly shopId: string; readonly words: string },
    ): Promise<string> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const company = await buyer(tx, userId, slug);
        const supplier = await supplierOf(tx, company, o.shopId);
        const plan = planEvent(supplier, o, await factsFor(tx, company, [supplier], now));
        if (!plan) throw new Refused("too_late", { why: "no_roast" });
        if (localTime(now, supplier.shop.timeZone).day > plan.askBy)
          throw new Refused("too_late", { why: "ask_by", askBy: plan.askBy });
        const account = await accountAt(tx, company, supplier, { now, words: words(o.words, 500) });
        const { id, number } = await tx.wholesale.addOrder({
          ...newOrder(plan.order, {
            company,
            account,
            kind: "event",
            now,
            by: userId,
            words: words(o.words),
          }),
          event: { on: o.on, people: o.people },
        });
        await tellShopAsked(tx, id);
        return number;
      }),

    // ---- the roaster ------------------------------------------------------------------------------

    /**
     * Yes or no to an event, to a sample, or to the first order of somebody new. A yes may change the bags: the company reads what it
     * gets and what it costs. Who is new gets an account with it.
     */
    answer: (
      m: Member,
      number: string,
      o: {
        readonly yes: boolean;
        readonly bags?: readonly Wanted[];
        readonly words?: string | null;
      },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const order = await mine(tx, m, number);
        if (order.status !== "asked") throw new Refused("too_late");
        const said = words(o.words, 500);
        if (!o.yes) {
          await endOrder(tx, order, { by: "roastery", because: said, now });
        } else {
          const account = await tx.wholesale.account({ id: order.accountId });
          if (!account) throw new NotFound("account");
          // A yes to somebody new is a yes to the account, with the terms that everybody has.
          if (account.status !== "open" && order.kind !== "sample")
            await openAccount(tx, account, { pays: account.pays, payDays: account.payDays }, now);
          await placeAsked(tx, order, { now, ...(o.bags ? { bags: o.bags } : {}) });
        }
        await tellCompany(tx, "business_answer", { orderId: order.id, ...(said ? { words: said } : {}) });
      }),

    /** An order that came by phone or as a text (Web 13.6). The company gets the same email as if it had ordered here. */
    type: (
      m: Member,
      accountId: string,
      lines: readonly Wanted[],
    ): Promise<readonly { readonly number: string }[]> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const account = await tx.wholesale.account({ id: accountId });
        if (account?.shopId !== m.shopId) throw new NotFound("account");
        if (account.status !== "open") throw new Refused("too_late", { why: account.status });
        const company = await tx.wholesale.company({ id: account.companyId });
        if (!company) throw new NotFound("company");
        const supplier = await supplierOf(tx, company, m.shopId);
        const planned = planOrders([supplier], lines, await factsFor(tx, company, [supplier], now));
        if (planned.length === 0) throw new Refused("invalid_request", { field: "lines" });
        const made: { number: string }[] = [];
        for (const p of planned) {
          made.push(
            await tx.wholesale.addOrder(newOrder(p, { company, account, kind: "order", now, by: null })),
          );
        }
        await tellCompany(tx, "business_ordered", {
          companyId: company.id,
          numbers: made.map((x) => x.number).join(" "),
        });
        return made;
      }),

    /** The roaster cannot make it. */
    callOff: (m: Member, number: string, because: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const order = await mine(tx, m, number);
        if (order.status !== "placed") throw new Refused("too_late");
        const said = words(because, 500);
        if (!said) throw new Refused("invalid_request", { field: "words" });
        await endOrder(tx, order, { by: "roastery", because: said, now });
        await tellCompany(tx, "business_called_off", { orderId: order.id });
        const regular = order.regularId ? await tx.wholesale.regular(order.regularId) : null;
        if (regular) await planRegular(tx, regular, now);
      }),
  };
}

/** So long before an event a box has to leave. */
const BOX_DAYS = 4;
/** Coffee for an event is no older than that when it is brewed. */
const FRESH_DAYS = 10;
/** Roasts this close together are equally good, and then one with a decaf in it wins. */
const EQUAL_DAYS = 7;

export interface EventPlan {
  readonly order: PlannedOrder;
  readonly askBy: PlainDate;
}
/**
 * The last roast that is out of the door before the day of the event, with something in it for everybody. Null: there is none.
 * We know the roasts of four weeks, so for a day further away there is none yet.
 */
export function planEvent(
  supplier: Supplier,
  o: { readonly on: PlainDate; readonly people: number },
  facts: OrderFacts,
): EventPlan | null {
  const { way, list } = supplier;
  if (!way) return null;
  const bags = bagsForEvent(o.people);
  const plans = [...new Map(list.flatMap((c) => c.roasts).map((r) => [r.id, r])).values()]
    .sort((a, b) => (a.roastOn < b.roastOn ? 1 : -1))
    .flatMap((roast) => {
      const picked = coffeeForEvent(
        bags,
        list.filter((c) => c.roasts.some((r) => r.id === roast.id)),
      );
      if (picked.length === 0) return [];
      const order = priced(
        supplier,
        way,
        roast,
        picked.map((p) => ({ ...lineFrom(p.coffee), bags: p.bags })),
        facts,
      );
      const there = way === "shipping" ? addDays(order.goesOutOn, BOX_DAYS) : order.goesOutOn;
      const isFresh = roast.roastOn >= addDays(o.on, -FRESH_DAYS);
      return there <= o.on && isFresh ? [{ order, hasDecaf: picked.some((p) => p.coffee.decaf) }] : [];
    });
  const [last] = plans;
  if (!last) return null;
  const soon = addDays(last.order.roast.roastOn, -EQUAL_DAYS);
  const best = plans.find((p) => p.hasDecaf && p.order.roast.roastOn > soon) ?? last;
  return { order: best.order, askBy: askEventBy(best.order.roast.roastOn) };
}
/** The first day on which the roasts before this event are known. */
export const askEventFrom = (on: PlainDate): PlainDate => addDays(on, FRESH_DAYS - KNOWN_DAYS);
