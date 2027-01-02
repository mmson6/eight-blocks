import { localTime } from "../../shared/local-time";
import { cents } from "../../shared/money";
import { addMonths } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { BAG_GRAMS } from "../../wholesale/bags";
import type { Pays } from "../../wholesale/terms";
import { hasLeft } from "../joining/notice";
import { isThereFor } from "../menu";
import type { Tx } from "../tx";
import type { Company, EndedBy, WholesaleAccount, WholesaleLine, WholesaleOrder } from "./book";
import {
  type OrderFacts,
  priced,
  regionsOf,
  roastsWithAll,
  type Supplier,
  sumOf,
  suppliersOf,
  taxOn,
  todayFor,
  type Wanted,
} from "./sheet";

// What several use cases of this folder do with an order or an account.

const LONGEST_WORDS = 1000;
/** One bag of 12 oz of one coffee. */
export const SAMPLE_GRAMS = 340;
/** So many days a roaster has for a yes. Then we say no in its place, so nobody waits for good. */
export const ANSWER_DAYS = 7;

export const words = (text: string | null | undefined, most = LONGEST_WORDS): string | null => {
  const typed = text?.trim() ?? "";
  if (typed.length > most) throw new Refused("invalid_request", { field: "words" });
  return typed === "" ? null : typed;
};

/** Everything the sums of new orders need. */
export async function factsFor(
  tx: Tx,
  company: Company,
  suppliers: readonly Supplier[],
  now: Date,
): Promise<OrderFacts> {
  return { company, taxRates: await tx.shopping.taxRates(regionsOf(company, suppliers)), now };
}

/** The roaster hears at once that somebody waits for its yes. */
export const tellShopAsked = (tx: Tx, orderId: string, again = false): Promise<void> =>
  tx.outbox.add({
    kind: "email",
    email: "wholesale_asked",
    about: { orderId, ...(again ? { again: "yes" } : {}) },
  });
export const tellCompany = (tx: Tx, email: string, about: Readonly<Record<string, string>>): Promise<void> =>
  tx.outbox.add({ kind: "email", email, about });

/** They sent a certificate that this roaster has not looked at. */
export const hasNewerCertificate = (
  company: Pick<Company, "certificate">,
  account: Pick<WholesaleAccount, "certificateKey">,
): boolean => company.certificate !== null && company.certificate.key !== account.certificateKey;

/** An order that ends before it went out. */
export async function endOrder(
  tx: Tx,
  order: WholesaleOrder,
  o: { readonly by: EndedBy; readonly because?: string | null; readonly now: Date },
): Promise<void> {
  await tx.wholesale.saveOrder(order.id, {
    status: order.status === "asked" && o.by !== "company" ? "declined" : "cancelled",
    ended: { at: o.now, by: o.by, because: o.because ?? null },
  });
}

/** The roaster says no to a business that asked, or cannot answer anymore. */
export async function declineAccount(
  tx: Tx,
  account: WholesaleAccount,
  said: string | null,
  now: Date,
): Promise<void> {
  await tx.wholesale.saveAccount(account.id, { status: "declined", endedAt: now });
  for (const order of await tx.wholesale.orders({ accountId: account.id, statuses: ["asked"] }))
    await endOrder(tx, order, { by: "roastery", because: said, now });
  await tellCompany(tx, "business_account", { accountId: account.id, ...(said ? { words: said } : {}) });
}

/** No new orders, and nothing regular anymore. What is placed still goes out, and what is owed is still owed. */
export async function closeAccount(tx: Tx, account: WholesaleAccount, now: Date): Promise<void> {
  await tx.wholesale.saveAccount(account.id, { status: "closed", endedAt: now });
  for (const r of await tx.wholesale.regulars({ companyId: account.companyId })) {
    if (r.accountId !== account.id) continue;
    await tx.wholesale.saveRegular(r.id, { status: "stopped", pausedUntil: null, stoppedAt: now });
    const { open } = await tx.wholesale.turns(r.id);
    if (open?.openUntil && open.openUntil > now)
      await endOrder(tx, open, { by: "roastery", because: "closed", now });
  }
  // An event or a sample that nobody has said yes to.
  for (const order of await tx.wholesale.orders({ accountId: account.id, statuses: ["asked"] }))
    await endOrder(tx, order, { by: "roastery", because: "closed", now });
  await tellCompany(tx, "business_account", { accountId: account.id });
}

/** One bag of a coffee on the list. */
export const lineFrom = (c: Supplier["list"][number]): WholesaleLine => ({
  rowId: c.rowId,
  productId: c.productId,
  name: c.name,
  bags: 1,
  grams: BAG_GRAMS,
  price: c.price,
});

/**
 * The roaster says yes to a business. From now on its orders are orders, and what waited for this yes goes into a roast. The rates
 * are those that the roaster said yes to, and the first months begin today.
 */
export async function openAccount(
  tx: Tx,
  account: WholesaleAccount,
  terms: { readonly pays: Pays; readonly payDays: number | null },
  now: Date,
): Promise<void> {
  const company = await tx.wholesale.company({ id: account.companyId });
  const offer = await tx.wholesale.offer(account.shopId);
  if (!company || !offer) throw new NotFound("account");
  if (account.broughtBy === "eightblocks" && terms.pays !== "here")
    throw new Refused("invalid_request", { field: "pays" });
  const notice = await tx.notices.open(account.shopId);
  if (notice && hasLeft(notice, now)) throw new Refused("too_late", { why: "left" });
  const today = await todayFor(tx, company, now);
  await tx.wholesale.saveAccount(account.id, {
    status: "open",
    pays: terms.pays,
    payDays: terms.pays === "delivery" ? terms.payDays : null,
    // One that is opened again keeps its own. Its first months were over, or go on.
    ...(account.openedAt
      ? {}
      : { rates: { ...offer.rates, firstUntil: addMonths(today, offer.rates.firstMonths) }, openedAt: now }),
    endedAt: null,
  });
  const waiting = await tx.wholesale.orders({ accountId: account.id, statuses: ["asked"] });
  // An event has a yes of its own, because the roaster looks at the day and the bags.
  for (const order of waiting) {
    if (order.kind === "event") continue;
    try {
      await placeAsked(tx, order, { now });
    } catch (error) {
      // Its coffee has sold out meanwhile, for example. The yes to the business stays a yes.
      await endOrder(tx, order, { by: "clock", because: whyNot(error), now });
      await tellCompany(tx, "business_called_off", { orderId: order.id });
    }
  }
}

/** Why there is no place for it now (`placeAsked`), in the words of an order that ended. Every other mistake goes on. */
export function whyNot(error: unknown): "shop_away" | "no_roast" | "sold_out" {
  if (!(error instanceof Refused)) throw error;
  return error.code === "shop_paused" ? "shop_away" : error.code === "roast_closed" ? "no_roast" : "sold_out";
}

/**
 * What waited for a yes gets its place in a roast. Orders for the one that it asked for may have closed, and the certificate or a
 * price may be another one now.
 */
export async function placeAsked(
  tx: Tx,
  order: WholesaleOrder,
  o: { readonly now: Date; readonly bags?: readonly Wanted[] },
): Promise<void> {
  const company = await tx.wholesale.company({ id: order.companyId });
  if (!company) throw new NotFound("company");
  const [supplier] = await suppliersOf(tx, company, order.shopId, { alsoAway: true });
  // On a break it can still be placed for a roast after it, if they are back before orders for that one close.
  const isThere =
    supplier &&
    (order.roastOn && order.openUntil
      ? isThereFor(supplier.shop, { roastOn: order.roastOn, orderBy: order.openUntil })
      : supplier.shop.takesOrders);
  if (!supplier || !isThere) throw new Refused("shop_paused");
  const facts = await factsFor(tx, company, [supplier], o.now);
  const wanted =
    o.bags?.filter((b) => b.bags > 0) ?? order.lines.map((l) => ({ rowId: l.rowId, bags: l.bags }));
  const coffees = supplier.list.filter((c) => wanted.some((w) => w.rowId === c.rowId));
  if (coffees.length === 0) throw new Refused("sold_out");
  const roasts = roastsWithAll(coffees);
  const roast =
    roasts.find((r) => r.id === order.roastId) ?? (order.kind === "event" ? undefined : roasts[0]);
  const isFree = order.kind === "sample";
  const lines = coffees.map((c): WholesaleLine => {
    const before = order.lines.find((l) => l.rowId === c.rowId);
    const bags = wanted.find((w) => w.rowId === c.rowId)?.bags ?? 1;
    return {
      ...lineFrom(c),
      bags,
      grams: isFree ? (before?.grams ?? SAMPLE_GRAMS) : BAG_GRAMS,
      price: isFree ? cents(0) : c.price,
    };
  });
  // The roast of an event is closed only if the roaster let it. Then it stays the day that both have in mind.
  if (!roast && order.kind !== "event") throw new Refused("roast_closed");
  const today = localTime(o.now, supplier.shop.timeZone).day;
  const coffee = sumOf(lines);
  const { taxBps, tax } = taxOn(coffee, {
    shop: supplier.shop,
    company,
    account: supplier.account,
    taxRates: facts.taxRates,
    today,
  });
  const planned = roast ? priced(supplier, order.getsThere, roast, lines, facts) : null;
  await tx.wholesale.saveOrder(order.id, {
    status: "placed",
    placedAt: order.placedAt ?? o.now,
    lines,
    coffee,
    taxBps,
    tax,
    feeBps: planned?.feeBps ?? order.feeBps,
    ...(planned && roast
      ? {
          roastId: roast.id,
          roastOn: roast.roastOn,
          openUntil: roast.orderBy,
          goesOutOn: planned.goesOutOn,
        }
      : {}),
  });
}
