import { payoutSent, taxPayoutSent } from "../../books/entries";
import {
  lastPayoutDay,
  lastTaxPeriod,
  leavesNow,
  type PaidPeriod,
  taxPeriodOf,
  weekPaidIn,
} from "../../books/payout-day";
import type { PaymentNews } from "../../ports/payment-gateway";
import type { MoneySent, MoneyToSend, PayoutGateway } from "../../ports/payout-gateway";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { atLocal, localTime } from "../../shared/local-time";
import type { Cents } from "../../shared/money";
import type { FilesEvery } from "../../shared/period";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { ChangedMeanwhile, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { allOf, oneByOne } from "../one-by-one";
import type { Member } from "../orders/shop";
import { asPerson } from "../shop/coffees";
import type { Tx } from "../tx";

// The money of the shops, from our account to their bank (Web 9.1, 9.2, 5.13, 5.34). A payout is what the books say:
// it pays every line that is open for this shop and belongs to an order the customer has.

export type PayoutKind = "sales" | "sales_tax";

export interface ShopToPay {
  readonly id: string;
  readonly timeZone: string;
  readonly currency: string;
  readonly accountId: string;
  /** How often it sends its sales tax form. null: it has not told us, then every month. */
  readonly filesEvery: FilesEvery | null;
  /** It gave notice (Web 9.6). */
  readonly leaving: {
    readonly lastOrderOn: PlainDate;
    readonly openOrders: number;
    readonly lastReleasedAt: Date | null;
    readonly reportDays: number;
  } | null;
}

/** Lines of the books that no payout has paid. Locked until the transaction ends. */
export interface OpenLines {
  readonly ids: readonly string[];
  readonly owed: Cents;
}

export interface PayoutRecord {
  readonly id: string;
  readonly shopId: string;
  readonly kind: PayoutKind;
  readonly status: "planned" | "sent" | "paid" | "failed";
  readonly amount: Cents;
  readonly currency: string;
  readonly accountId: string;
  readonly from: PlainDate;
  readonly until: PlainDate;
  readonly tries: number;
  /** It stands in the shop's account at the payment company already, and only the way to the bank is left. */
  readonly isTransferred: boolean;
}

export interface Payouts {
  /** Every shop with a bank, also one that does not sell anymore. */
  shopsToPay(only?: string): Promise<ShopToPay[]>;
  /** At this bank. In the week in which a roastery is sold, the old owner gets one and the new owner another one. */
  has(shopId: string, kind: PayoutKind, until: PlainDate, accountId: string): Promise<boolean>;
  /** Since when it waits to be sent. "gone": it has left. Null: nobody has planned one for this period. */
  waitsSince(
    shopId: string,
    kind: PayoutKind,
    until: PlainDate,
    accountId: string,
  ): Promise<Date | "gone" | null>;
  /** The coffee money of orders that the customers had before this moment, or that ended before anybody had them. */
  openSales(shopId: string, before: Date): Promise<OpenLines>;
  /** The sales tax we set aside, booked before this moment. `doneBefore`: only of orders that the customers had by then, or that had ended. */
  openTax(shopId: string, before: Date, doneBefore?: Date): Promise<OpenLines>;
  plan(o: {
    readonly shopId: string;
    readonly accountId: string;
    readonly kind: PayoutKind;
    readonly period: PaidPeriod;
    readonly lines: OpenLines;
    readonly at: Date;
  }): Promise<{ readonly id: string }>;
  get(id: string): Promise<PayoutRecord>;
  /** For an owner of this shop. */
  mine(shopId: string, id: string): Promise<PayoutRecord>;
  failedOf(accountId: string): Promise<PayoutRecord[]>;
  /** False: somebody wrote it down already. */
  transferred(id: string, transferId: string): Promise<boolean>;
  /** On its way to the bank, with this attempt. False: somebody wrote it down already. */
  sent(p: PayoutRecord, attempt: number, answer: MoneySent, at: Date): Promise<boolean>;
  /**
   * What became of it. `known`: it says nothing new, or it is about an earlier try. `too_early`: our own answer is not
   * written down yet.
   */
  settle(
    id: string,
    news: { readonly attempt: number; readonly became: "paid" | "failed"; readonly note: string | null },
  ): Promise<"changed" | "known" | "too_early">;
  /** How the shop's account stands. Null: no shop has it. */
  account(
    accountId: string,
    now: { readonly canBePaid: boolean; readonly bankLast4: string | null },
  ): Promise<{ readonly shopId: string; readonly firstTime: boolean } | null>;
}

interface Deps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly payouts: PayoutGateway;
}

/** What the bank statement of the shop shows. */
const DESCRIPTION = "Eight Blocks";

/**
 * Asked every half hour. From Wednesday morning on it closes the week before, one shop after the other. A payout is
 * never below zero: what a shop owes stays open and comes off the next one.
 */
export const makePlanPayouts =
  ({ unit, clock }: Pick<Deps, "unit" | "clock">) =>
  async (): Promise<number> => {
    const shops = await unit.run(SYSTEM, async (tx) =>
      (await tx.shopping.isOff("send_payouts")) ? [] : tx.payouts.shopsToPay(),
    );
    return oneByOne(shops, async (shop) => {
      const at = clock.now();
      const now = localTime(at, shop.timeZone);
      const plan = (kind: PayoutKind, period: PaidPeriod): Promise<number> =>
        unit.run(SYSTEM, async (tx) => {
          if (await tx.payouts.has(shop.id, kind, period.until, shop.accountId)) return 0;
          const before = atLocal(addDays(period.until, 1), 0, shop.timeZone);
          const lines =
            kind === "sales"
              ? await tx.payouts.openSales(shop.id, before)
              : await tx.payouts.openTax(shop.id, before);
          if (lines.owed <= 0) return 0;
          const { id } = await tx.payouts.plan({
            shopId: shop.id,
            accountId: shop.accountId,
            kind,
            period,
            lines,
            at,
          });
          await tx.outbox.add({ kind: "payout", about: { payoutId: id } });
          return 1;
        });
      const week = weekPaidIn(now.day);
      const tax = lastTaxPeriod(shop.filesEvery ?? "month", now.day);
      return allOf(
        async () => leavesNow(week.arrives, now) && !waitsForTheLast(shop, now) && plan("sales", week),
        async () => leavesNow(tax.arrives, now) && plan("sales_tax", tax),
      );
    });
  };

/** Friday, 5:00 pm: what is not at the bank by now comes next week **(proposed)**. */
const LATE_FROM = 17 * 60;
/** One that was planned in the last hour is leaving right now. */
const LEAVING_MS = 3_600_000;

/**
 * It is Friday evening, and the money of the week has not left: we have stopped all payouts, or the payment company is silent. Each shop
 * reads once that this is on us (docs/FLOWS.md, part 6).
 */
export const makeTellLatePayouts =
  ({ unit, clock }: Pick<Deps, "unit" | "clock">) =>
  async (): Promise<number> => {
    const shops = await unit.run(SYSTEM, (tx) => tx.payouts.shopsToPay());
    return oneByOne(shops, async (shop) => {
      const at = clock.now();
      const now = localTime(at, shop.timeZone);
      const week = weekPaidIn(now.day);
      if (now.day !== week.arrives || now.minutes < LATE_FROM || waitsForTheLast(shop, now)) return 0;
      return unit.run(SYSTEM, async (tx) => {
        const waits = await tx.payouts.waitsSince(shop.id, "sales", week.until, shop.accountId);
        if (waits === "gone" || (waits && at.getTime() - waits.getTime() < LEAVING_MS)) return 0;
        const before = atLocal(addDays(week.until, 1), 0, shop.timeZone);
        if (!waits && (await tx.payouts.openSales(shop.id, before)).owed <= 0) return 0;
        if (!(await tx.once(`payout_late:${shop.id}:${week.from}`))) return 0;
        const about = { roasteryId: shop.id, from: week.from, until: week.until };
        await tx.outbox.add({ kind: "email", email: "payout_late", about });
        return 1;
      });
    });
  };

/** The last money of a shop that leaves waits, because a customer can still report a mistake. */
function waitsForTheLast(
  shop: ShopToPay,
  now: { readonly day: PlainDate; readonly minutes: number },
): boolean {
  const { leaving } = shop;
  if (!leaving || now.day <= leaving.lastOrderOn || leaving.openOrders > 0) return false;
  if (leaving.lastReleasedAt === null) return false;
  const last = localTime(leaving.lastReleasedAt, shop.timeZone).day;
  return !leavesNow(lastPayoutDay(last, leaving.reportDays), now);
}

/**
 * A roastery changes hands (Web 9.7). What the old owner earned until this moment goes to the old bank now, and does not
 * wait for Friday. So does the sales tax on it: the state wants it with the last form of whoever has sold the coffee. Orders that are still open
 * belong to whoever makes them.
 */
export async function payUntilNow(tx: Tx, shopId: string, at: Date): Promise<void> {
  const [shop] = await tx.payouts.shopsToPay(shopId);
  if (!shop) return;
  const { day } = localTime(at, shop.timeZone);
  // "Until now" takes this very moment in.
  const now = new Date(at.getTime() + 1);
  const has = (kind: PayoutKind, until: PlainDate) => tx.payouts.has(shopId, kind, until, shop.accountId);
  const pay = async (
    kind: PayoutKind,
    o: { readonly from: PlainDate; readonly until: PlainDate },
    lines: OpenLines,
  ): Promise<void> => {
    if (lines.owed <= 0 || (await has(kind, o.until))) return;
    const { id } = await tx.payouts.plan({
      shopId,
      accountId: shop.accountId,
      kind,
      period: { from: o.from, until: o.until, arrives: addDays(day, 3) },
      lines,
      at,
    });
    await tx.outbox.add({ kind: "payout", about: { payoutId: id } });
  };
  // One payout for each week: if the usual one has gone out, this is the one of the week that runs.
  const week = weekPaidIn(day);
  const from = (await has("sales", week.until)) ? addDays(week.until, 1) : week.from;
  await pay("sales", { from, until: day }, await tx.payouts.openSales(shopId, now));
  // Each month, or each quarter, has a form of its own.
  const every = shop.filesEvery ?? "month";
  const last = lastTaxPeriod(every, day);
  const lastEnds = atLocal(addDays(last.until, 1), 0, shop.timeZone);
  await pay("sales_tax", last, await tx.payouts.openTax(shopId, lastEnds, now));
  const running = { from: taxPeriodOf(every, day).from, until: day };
  await pay("sales_tax", running, await tx.payouts.openTax(shopId, now, now));
}

const toSend = (p: PayoutRecord, attempt: number): MoneyToSend => ({
  id: p.id,
  attempt,
  accountId: p.accountId,
  amount: p.amount,
  currency: p.currency,
  description: DESCRIPTION,
});

/** So long a payout waits before it asks again whether we let payouts leave. */
const ASK_AGAIN_MS = 15 * 60_000;

/**
 * The worker does what the row says: the money first, then the answer into the row and the books. A time: we have stopped the payouts after
 * this row was written, so it waits. That is no failed try, or it would be given up after a day.
 */
export const makeSendPayout =
  ({ unit, clock, payouts }: Deps) =>
  async (id: string): Promise<Date | null> => {
    const { payout: p, off } = await unit.run(SYSTEM, async (tx) => ({
      payout: await tx.payouts.get(id),
      off: await tx.shopping.isOff("send_payouts"),
    }));
    if (p.status !== "planned") return null;
    if (off) return new Date(clock.now().getTime() + ASK_AGAIN_MS);
    if (!p.isTransferred) {
      const transferId = await payouts.transfer(toSend(p, p.tries));
      // Written down at once. The bank can still refuse, and our balance there is smaller all the same.
      await unit.run(SYSTEM, async (tx) => {
        if (!(await tx.payouts.transferred(p.id, transferId))) return;
        const left = p.kind === "sales" ? payoutSent(p.amount) : taxPayoutSent(p.amount);
        const about = { roasteryId: p.shopId, payoutId: p.id, ref: p.id, at: clock.now() };
        await tx.books.write(left, about);
      });
    }
    await toTheBank({ unit, clock, payouts }, p, p.tries);
    return null;
  };

/** Their news: it arrived, or the bank sent it back (Web 5.34). */
export const makePayoutNews =
  ({ unit }: Pick<Deps, "unit">) =>
  (news: Extract<PaymentNews, { kind: "payout" }>): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      if (news.ourId === null) return;
      const { attempt, status, note } = news;
      const known = await tx.payouts.settle(news.ourId, { attempt, became: status, note });
      // They tell us again a little later, because this answer is not a yes.
      if (known === "too_early") throw new ChangedMeanwhile("The payout");
      if (known === "changed" && status === "failed") {
        await tx.outbox.add({ kind: "email", email: "payout_failed", about: { payoutId: news.ourId } });
      }
    });

/** Something about the account of a shop is new. A bank that works again gets what came back before. */
export const makeShopAccountNews =
  (deps: Deps) =>
  async (accountId: string): Promise<void> => {
    const { unit, payouts } = deps;
    const now = await payouts.look(accountId);
    const failed = await unit.run(SYSTEM, async (tx) => {
      const shop = await tx.payouts.account(accountId, now);
      if (!shop) return [];
      if (now.canBePaid && (await tx.setups.get(shop.shopId)).heldBecause === "bank_missing") {
        await tx.setups.hold(shop.shopId, null);
      }
      return now.canBePaid ? tx.payouts.failedOf(accountId) : [];
    });
    await oneByOne(failed, (p) => sendAgain(deps, p));
  };

/** The bank sent it back. The money waits in the shop's account, and goes out once more from there. */
const sendAgain = (deps: Deps, p: PayoutRecord): Promise<void> => toTheBank(deps, p, p.tries + 1);

async function toTheBank({ unit, clock, payouts }: Deps, p: PayoutRecord, attempt: number): Promise<void> {
  const answer = await payouts.payOut(toSend(p, attempt));
  await unit.run(SYSTEM, async (tx) => {
    if (!(await tx.payouts.sent(p, attempt, answer, clock.now()))) return;
    const again = attempt > p.tries ? { again: "yes" } : {};
    await tx.outbox.add({ kind: "email", email: "payout_sent", about: { payoutId: p.id, ...again } });
  });
}

/** "Send it again", after they changed something at their bank (Web 9.1). */
export const makeSendPayoutAgain =
  (deps: Deps) =>
  async (m: Member, id: string): Promise<void> => {
    const p = await deps.unit.run(asPerson(m), (tx) => tx.payouts.mine(m.shopId, id));
    if (p.status !== "failed") throw new Refused("too_late");
    const account = await deps.payouts.look(p.accountId);
    if (!account.canBePaid) throw new Refused("too_late", { why: "bank" });
    await sendAgain(deps, p);
  };
