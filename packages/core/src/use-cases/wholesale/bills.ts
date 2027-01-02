import { disputeMoved, invoicePaid, invoiceTakenBack } from "../../books/entries";
import type { DisputeState, PaymentGateway } from "../../ports/payment-gateway";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { UNDO_OUT_MINUTES } from "../../shared/limits";
import { localTime } from "../../shared/local-time";
import { applyRate, type Cents, cents } from "../../shared/money";
import { monthOf, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { billFees, daysLate, dueOn, mayRemindAgain, remindNow, stopsOrders } from "../../wholesale/bill";
import { mayLeave } from "../../wholesale/order-now";
import { paysNoTax } from "../../wholesale/terms";
import { oneByOne } from "../one-by-one";
import { hasWaited, type Member, type TapTime, tappedAt } from "../orders/shop";
import type { Tx } from "../tx";
import type { BillPart, WholesaleAccount, WholesaleBill, WholesaleOrder } from "./book";
import { billNow, mayChange, useCredits, voidIfNothing } from "./on-a-bill";
import { planRegular } from "./plan-regular";
import { companyOf } from "./sheet";
import { tellCompany, words } from "./steps";
import { asItLeft, comesOff, stopForBusinesses, stoppedIn } from "./stopped";

// What went out and what is owed (Web 13.7, 13.14). A delivery stands on a bill from the moment it leaves. Ours are paid here, and
// each roaster gets its part with the next payout. A bill of a roaster is paid to the roaster, and we only write down that it is.

export interface BillDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly payments: Pick<PaymentGateway, "begin" | "charge" | "state" | "giveUp">;
}

export type BillAnswer =
  | { readonly status: "paid" | "on_its_way" }
  | { readonly status: "bank_asks"; readonly browserSecret: string }
  | { readonly status: "declined"; readonly because: string };

/** Somebody went to their bank and never came back. */
const HALF_PAID_MINUTES = 30;

const later = (at: Date, minutes: number): Date => new Date(at.getTime() + minutes * 60_000);

/** The bill for something that goes out today. */
async function billFor(tx: Tx, account: WholesaleAccount, today: PlainDate, at: Date): Promise<string> {
  const due = dueOn(account.pays, account.payDays, today);
  const { companyId, shopId } = account;
  if (account.pays === "delivery") {
    const id = await tx.wholesale.addBill({ companyId, shopId, issuedOn: today, dueOn: due, at });
    await tx.outbox.add(
      { kind: "email", email: "business_bill", about: { billId: id, what: "new" } },
      later(at, UNDO_OUT_MINUTES),
    );
    return id;
  }
  const collects = account.pays === "here" ? null : shopId;
  return tx.wholesale.collecting({ companyId, shopId: collects, month: monthOf(today), dueOn: due, at });
}

export function makeWholesaleBills({ unit, clock, payments }: BillDeps) {
  const mine = async (tx: Tx, m: Member, number: string): Promise<WholesaleOrder> => {
    const order = await tx.wholesale.order({ number });
    if (order?.shopId !== m.shopId) throw new NotFound("order");
    return order;
  };
  const billOfShop = async (tx: Tx, m: Member, number: string): Promise<WholesaleBill> => {
    const bill = await tx.wholesale.bill({ number });
    if (bill?.shopId !== m.shopId) throw new NotFound("invoice");
    return bill;
  };
  const zoneOf = async (tx: Tx, shopId: string): Promise<string> => {
    const [shop] = await tx.shopping.shops([shopId]);
    if (!shop) throw new NotFound("roastery");
    return shop.timeZone;
  };
  const companyToday = async (tx: Tx, companyId: string, now: Date): Promise<PlainDate> => {
    const company = await tx.wholesale.company({ id: companyId });
    if (!company) throw new NotFound("company");
    return localTime(now, (await tx.wholesale.settings(company.marketId)).timeZone).day;
  };

  /** The payment company says how it stands. Whoever comes first, the page or the news, does the work. */
  async function settle(paymentId: string): Promise<void> {
    const state = await payments.state(paymentId);
    if (!("billId" in state.about)) return;
    const { billId } = state.about;
    await unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const bill = await tx.wholesale.bill({ id: billId });
      if (!bill || bill.status === "paid" || bill.status === "void") return;
      // Another try is running already.
      if (bill.paymentId !== null && bill.paymentId !== paymentId) return;
      // It has paid this bill once, and then a bank took the money back. The payment company still calls it paid.
      if ((await tx.books.entries({ ref: paymentId, kinds: ["invoice_paid"] })).length > 0) return;
      if (state.status === "working") {
        if (bill.status === "on_its_way") return;
        await tx.wholesale.saveBill(bill.id, {
          ...(await issued(tx, bill, now)),
          status: "on_its_way",
          paymentId,
          payingSince: null,
          onItsWayAt: now,
        });
        return;
      }
      if (state.status === "declined") {
        // Whoever stands in front of the page reads it there. Days later only an email reaches them.
        const wasOnItsWay = bill.status === "on_its_way";
        await tx.wholesale.saveBill(bill.id, { status: "due", payingSince: null, onItsWayAt: null });
        if (!wasOnItsWay) return;
        await tellCompany(tx, "business_bill", {
          billId: bill.id,
          what: "failed",
          at: now.toISOString(),
        });
        return;
      }
      if (state.status !== "paid") return;
      const company = await tx.wholesale.company({ id: bill.companyId });
      if (!company) throw new NotFound("company");
      const rates = await tx.wholesale.settings(company.marketId);
      const paidWith = state.paidWith ?? "card";
      const { parts } = await billNow(tx, bill);
      const fees = billFees(
        paidWith,
        rates,
        parts.map((p) => cents(p.coffee + p.tax)),
      );
      const final = parts.map((p, i): BillPart => ({ ...p, cardFee: fees[i] ?? cents(0) }));
      await tx.wholesale.saveParts(bill.id, final);
      await tx.wholesale.saveBill(bill.id, {
        ...(await issued(tx, bill, now)),
        status: "paid",
        paymentId,
        payingSince: null,
        paidAt: now,
        paidWith,
      });
      for (const p of final)
        await tx.books.write(invoicePaid(p), {
          roasteryId: p.shopId,
          ref: paymentId,
          memo: bill.number,
          at: now,
        });
      await tellCompany(tx, "business_bill", { billId: bill.id, what: "paid" });
    });
  }

  /** What it costs is decided when it goes out. The roaster may have looked at the certificate since they ordered. */
  const asItIsSold = async (
    tx: Tx,
    order: WholesaleOrder,
    today: PlainDate,
  ): Promise<{ readonly account: WholesaleAccount; readonly order: WholesaleOrder }> => {
    const account = await tx.wholesale.account({ id: order.accountId });
    const company = await tx.wholesale.company({ id: order.companyId });
    if (!account || !company) throw new NotFound("account");
    const { certificateFrom } = account;
    const isFree = paysNoTax({ sellsItOn: company.sellsItOn, certificateFrom }, today);
    return { account, order: isFree && order.taxBps > 0 ? { ...order, taxBps: 0, tax: cents(0) } : order };
  };

  /** A month that somebody pays before its end is whole with this. What goes out later stands on the next bill. */
  const issued = async (tx: Tx, bill: WholesaleBill, now: Date) =>
    bill.issuedOn ? {} : { issuedOn: await companyToday(tx, bill.companyId, now) };

  return {
    /** "It went out": it stands on a bill now, and the company hears it. */
    wentOut: (
      m: Member,
      numbers: readonly string[],
      tracking: string | null,
      when: TapTime = {},
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        // What the tablet did not know then is nobody's fault, and the bags are gone.
        const isLate = hasWaited(now, tappedAt(now, when));
        const today = localTime(now, await zoneOf(tx, m.shopId)).day;
        await tx.wholesale.holdAll({ orders: numbers });
        for (const number of new Set(numbers)) {
          const known = await mine(tx, m, number);
          if (known.status === "out") continue;
          const left = isLate ? asItLeft(known) : known;
          if (left.status !== "placed" && left === known) throw new Refused("too_late", { number });
          // It leaves after its roast, and never before.
          if (!mayLeave(left, today)) throw new Refused("too_late", { why: "not_roasted", number });
          if (!isLate && (await stoppedIn(tx, left)).length > 0)
            throw new Refused("too_late", { why: "batch_stopped", number });
          const { account, order } = await asItIsSold(tx, left, today);
          await tx.wholesale.saveOrder(order.id, {
            status: "out",
            outAt: now,
            tracking: words(tracking, 60),
            fee: applyRate(order.coffee, order.feeBps),
            ...(order === known
              ? {}
              : {
                  lines: order.lines,
                  takenOut: order.takenOut,
                  coffee: order.coffee,
                  taxBps: order.taxBps,
                  tax: order.tax,
                  ended: order.ended,
                }),
          });
          if (order.kind !== "sample" && order.coffee > 0) {
            const billId = await billFor(tx, account, today, now);
            await tx.wholesale.saveOrder(order.id, { billId });
            await useCredits(tx, billId, order.companyId);
            await voidIfNothing(tx, { id: billId });
          }
          await tx.outbox.add(
            { kind: "email", email: "business_out", about: { orderId: order.id } },
            later(now, UNDO_OUT_MINUTES),
          );
          const regular = order.regularId ? await tx.wholesale.regular(order.regularId) : null;
          if (regular) await planRegular(tx, regular, now);
          // They have it, and have read that it does not come. Now they hear what to do with it.
          for (const id of new Set(known.takenOut.map((t) => t.stopId))) {
            const stop = left === known ? null : await tx.stops.get(id);
            if (stop && !stop.reopenedAt) await stopForBusinesses(tx, stop, now);
          }
        }
      }),

    /** "Take it back": it is still here. Ten minutes, and nobody has heard of it. */
    notOut: (m: Member, number: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const order = await mine(tx, m, number);
        if (order.status !== "out" || !order.outAt || now > later(order.outAt, UNDO_OUT_MINUTES))
          throw new Refused("too_late");
        const bill = order.billId ? await tx.wholesale.bill({ id: order.billId }) : null;
        const isAlone = bill !== null && (await billNow(tx, bill)).orders.length === 1;
        // Something older has paid for all of it, so nobody else has anything to do with this bill.
        const isCovered = isAlone && bill.status === "void";
        if (bill && !mayChange(bill) && !isCovered) throw new Refused("too_late", { why: "is_paid" });
        // It would come off a bill on which it never stood.
        if ((await tx.wholesale.credits({ orderId: order.id })).length > 0)
          throw new Refused("too_late", { why: "taken_off" });
        if (order.regularId && !order.askedOutAt) {
          // The next turn was planned when this one left. Only one of them can wait. If we had asked about this one, the next was there before.
          const { open } = await tx.wholesale.turns(order.regularId);
          if (open) await tx.wholesale.dropTurn(open.id);
        }
        await tx.wholesale.saveOrder(order.id, {
          status: "placed",
          outAt: null,
          tracking: null,
          billId: null,
          fee: cents(0),
        });
        if (!bill) return;
        const { orders, credits } = await billNow(tx, bill);
        await tx.wholesale.freeCredits(credits.map((c) => c.id));
        if (orders.length === 0) await tx.wholesale.dropBill(bill.id);
        else await useCredits(tx, bill.id, order.companyId);
      }),

    /** Something was wrong with it. It comes off its bill, or off the next one if this one is paid. */
    takeOff: (
      m: Member,
      number: string,
      o: { readonly coffee: Cents; readonly because: string },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const order = await mine(tx, m, number);
        if (order.status !== "out") throw new Refused("too_late");
        const because = words(o.because, 300);
        if (!because) throw new Refused("invalid_request", { field: "words" });
        const before = (await tx.wholesale.credits({ orderId: order.id })).reduce((n, c) => n + c.coffee, 0);
        if (o.coffee < 1 || before + o.coffee > order.coffee)
          throw new Refused("invalid_request", { field: "coffee", mostCents: order.coffee - before });
        const { next } = await comesOff(tx, order, { coffee: o.coffee, because, by: m.userId, now });
        await tellCompany(tx, "business_taken_off", {
          orderId: order.id,
          coffee: String(o.coffee),
          next: next ? "yes" : "",
          at: now.toISOString(),
        });
      }),

    // ---- paying -----------------------------------------------------------------------------------

    /** "Pay now" (Web 13.14): by card, or by bank transfer, which takes some days. */
    async pay(
      userId: string,
      slug: string,
      number: string,
      o: { readonly cardToken: string; readonly total: Cents; readonly returnUrl: string },
    ): Promise<BillAnswer> {
      const asked = await unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const company = await companyOf(tx, userId, slug);
        const bill = await tx.wholesale.bill({ number });
        if (bill?.companyId !== company.id || bill.shopId !== null) throw new NotFound("invoice");
        if (bill.status !== "open" && bill.status !== "due")
          throw new Refused("too_late", { why: bill.status });
        if (await tx.shopping.isOff("take_payments")) throw new Refused("closed_for_a_moment");
        const { total } = await billNow(tx, bill);
        if (total !== o.total) throw new Refused("total_changed", { totalCents: total });
        if (total === 0) throw new Refused("too_late", { why: "nothing" });
        // Closed now, so nothing is added and nothing comes off while the bank thinks.
        await tx.wholesale.saveBill(bill.id, {
          ...(await issued(tx, bill, now)),
          status: "due",
          payingSince: now,
        });
        const { currency } = await tx.wholesale.settings(company.marketId);
        return { bill, total, currency };
      });
      // Two of them can press at the same moment. It is one payment.
      const one = `bill:${asked.bill.id}:${asked.bill.paymentTry}`;
      const paymentId = await payments
        .begin({
          one,
          amount: asked.total,
          currency: asked.currency,
          about: { billId: asked.bill.id },
          description: `Invoice ${asked.bill.number}`,
          withBank: true,
          ...(asked.bill.paymentId ? { again: asked.bill.paymentId } : {}),
        })
        .catch(async (error: unknown) => {
          // No card was asked, and nobody pays it right now.
          await unit.run(SYSTEM, (tx) => tx.wholesale.saveBill(asked.bill.id, { payingSince: null }));
          throw error;
        });
      const status = await unit.run(SYSTEM, async (tx) => {
        const bill = await tx.wholesale.bill({ id: asked.bill.id });
        if (bill?.status === "due") await tx.wholesale.saveBill(bill.id, { paymentId });
        return bill?.status ?? "void";
      });
      // A colleague was faster. No card was asked.
      if (status === "paid" || status === "on_its_way") return { status };
      if (status !== "due") throw new Refused("too_late", { why: status });
      const state = await payments.charge(paymentId, {
        key: `${one}:${o.cardToken}`,
        cardToken: o.cardToken,
        returnUrl: o.returnUrl,
      });
      switch (state.status) {
        case "paid":
          await settle(state.paymentId);
          return { status: "paid" };
        case "bank_asks":
          return { status: "bank_asks", browserSecret: state.browserSecret ?? "" };
        case "declined":
          await settle(state.paymentId);
          return { status: "declined", because: state.declinedBecause ?? "ask_the_bank" };
        default:
          await settle(state.paymentId);
          return { status: "on_its_way" };
      }
    },
    settle,

    /** Every five minutes: somebody went to their bank and never came back. The payment ends, and the bill can change again. */
    async closeHalfPaid(): Promise<number> {
      const before = new Date(clock.now().getTime() - HALF_PAID_MINUTES * 60_000);
      const open = await unit.run(SYSTEM, (tx) => tx.wholesale.halfPaid(before));
      return oneByOne(open, async ({ id, paymentId }) => {
        // Paid after all, or their bank is at it: `settle` knows what follows from that.
        if (paymentId && (await payments.giveUp(paymentId)) !== "done") await settle(paymentId);
        await unit.run(SYSTEM, async (tx) => {
          const bill = await tx.wholesale.bill({ id });
          if (bill?.status !== "due" || !bill.payingSince || bill.payingSince >= before) return;
          await tx.wholesale.saveBill(id, {
            payingSince: null,
            paymentId: null,
            paymentTry: bill.paymentTry + 1,
          });
        });
        return 1;
      });
    },

    /** They say that the money has left for the roaster. The roaster looks at its bank. */
    saysSent: (userId: string, slug: string, number: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const company = await companyOf(tx, userId, slug);
        const bill = await tx.wholesale.bill({ number });
        if (bill?.companyId !== company.id || bill.shopId === null) throw new NotFound("invoice");
        if (bill.status !== "due") throw new Refused("too_late", { why: bill.status });
        await tx.wholesale.saveBill(bill.id, { status: "on_its_way", onItsWayAt: now });
        await tx.outbox.add({
          kind: "email",
          email: "wholesale_money",
          about: { billId: bill.id, at: now.toISOString() },
        });
      }),

    /** "It arrived": a check, or a transfer at the roaster's own bank. */
    arrived: (m: Member, number: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const bill = await billOfShop(tx, m, number);
        if (bill.status === "paid") return;
        if (bill.status === "void") throw new Refused("too_late");
        await tx.wholesale.saveBill(bill.id, {
          ...(await issued(tx, bill, now)),
          status: "paid",
          paidAt: now,
          paidWith: "outside",
        });
        await tellCompany(tx, "business_bill", { billId: bill.id, what: "paid" });
      }),
    /** The transfer did not come, or somebody pressed the wrong line. */
    notArrived: (m: Member, number: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const bill = await billOfShop(tx, m, number);
        const isOurs =
          bill.status === "on_its_way" || (bill.status === "paid" && bill.paidWith === "outside");
        if (!isOurs) throw new Refused("too_late");
        await tx.wholesale.saveBill(bill.id, {
          status: "due",
          onItsWayAt: null,
          paidAt: null,
          paidWith: null,
        });
      }),

    /** "Send a reminder" (Web 13.7). Every three days at most. */
    remind: (m: Member, number: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const bill = await billOfShop(tx, m, number);
        const zone = await zoneOf(tx, m.shopId);
        const today = localTime(now, zone).day;
        if (daysLate(bill, today) === 0) throw new Refused("too_late");
        const last = bill.remindedAt && localTime(bill.remindedAt, zone).day;
        if (!mayRemindAgain(last, today)) throw new Refused("too_often", { why: "reminded" });
        await tx.wholesale.saveBill(bill.id, { remindedAt: now });
        await tellCompany(tx, "business_bill", { billId: bill.id, what: "late", at: now.toISOString() });
      }),

    // ---- the clock --------------------------------------------------------------------------------

    /** Every hour: the bills of a month that is over go out, and late ones are reminded of. */
    async hourly(): Promise<void> {
      const waiting = await unit.look(SYSTEM, (tx) => tx.wholesale.bills({ statuses: ["open", "due"] }));
      await oneByOne(waiting, ({ id }) =>
        unit.run(SYSTEM, async (tx) => {
          const now = clock.now();
          const bill = await tx.wholesale.bill({ id });
          if (!bill) return;
          const company = await tx.wholesale.company({ id: bill.companyId });
          if (!company) return;
          const { timeZone } = await tx.wholesale.settings(company.marketId);
          const here = localTime(now, timeZone);
          // Nobody reads a bill at night.
          if (here.minutes < 8 * 60) return;
          if (bill.status === "open") {
            if (bill.month === null || monthOf(here.day) <= bill.month) return;
            const { total } = await billNow(tx, bill);
            await tx.wholesale.saveBill(id, { status: total === 0 ? "void" : "due", issuedOn: here.day });
            if (total > 0) await tellCompany(tx, "business_bill", { billId: id, what: "new" });
            return;
          }
          const late = daysLate(bill, here.day);
          if (remindNow(late, bill.reminders)) {
            await tx.wholesale.saveBill(id, { reminders: bill.reminders + 1, remindedAt: now });
            await tellCompany(tx, "business_bill", {
              billId: id,
              what: "late",
              at: now.toISOString(),
            });
          }
          // From today on they cannot order anything here. One of us calls before anybody is cross.
          if (bill.shopId === null && stopsOrders(late) && (await tx.once(`bill-stops:${id}`))) {
            await tx.outbox.add({ kind: "alarm", about: { what: "unpaid_bill", bill: bill.number } });
          }
        }),
      );
    },
  };
}
export type WholesaleBills = ReturnType<typeof makeWholesaleBills>;

/**
 * A bank took back what a business had paid, weeks later perhaps. A transfer that is taken back is gone at once. A card that is
 * disputed waits for an answer, and one of us gives it where the payment company asks for it. False: this was no bill.
 */
export async function billDisputed(
  tx: Tx,
  disputeId: string,
  state: DisputeState,
  at: Date,
): Promise<boolean> {
  const bill = await tx.wholesale.bill({ paymentId: state.paymentId });
  if (!bill) return false;
  const booked = await tx.books.entries({ ref: disputeId, kinds: ["dispute"] });
  const before = booked
    .flatMap((e) => e.lines)
    .reduce((n, l) => n + (l.account === "stripe_clearing" ? l.amount : 0), 0);
  const moved = state.moved - before;
  if (moved !== 0)
    await tx.books.write(disputeMoved(cents(moved)), { ref: disputeId, memo: bill.number, at });
  const isNew = await tx.once(`bill-dispute:${disputeId}:${state.status}`);
  if (!isNew) return true;
  await tx.outbox.add({
    kind: "alarm",
    about: { what: "bill_came_back", bill: bill.number, how: state.status },
  });
  if (state.status !== "lost" || bill.status !== "paid") return true;
  const parts = await tx.wholesale.parts([bill.id]);
  for (const p of parts)
    await tx.books.write(invoiceTakenBack(p), {
      roasteryId: p.shopId,
      ref: disputeId,
      memo: bill.number,
      at,
    });
  await tx.wholesale.saveBill(bill.id, {
    status: "due",
    paidAt: null,
    paidWith: null,
    onItsWayAt: null,
    paymentId: null,
    paymentTry: bill.paymentTry + 1,
  });
  await tellCompany(tx, "business_bill", { billId: bill.id, what: "failed", at: at.toISOString() });
  return true;
}
