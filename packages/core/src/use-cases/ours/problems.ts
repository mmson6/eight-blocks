import { newBagOnUs, onUsInstead } from "../../books/entries";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { reportForUs } from "../../problems/report-now";
import type { Clock } from "../../shared/clock";
import type { Cents } from "../../shared/money";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { reportAndOrder } from "../problems/report";
import { type StopKind, stopBag, takeStopBack, tellPeople } from "../problems/stops";
import type { OrderRecord, Tx } from "../tx";
import type { Us } from "./log";

// What only one of us can do about a problem (Web 10.5, 10.6, 10.25). The customer had the first answer from the rule, and it
// stays. `makeDecideReport` is for the reports that the rule left to us.

/** What a shop carries because of one report. */
export interface CarriedByShop {
  /** Money that went back, and the order that had paid. */
  readonly refunds: readonly { readonly id: string; readonly orderId: string }[];
  /** Free bags: what they cost in the shop, and what it got for them so far. */
  readonly newBags: readonly { readonly orderId: string; readonly price: Cents; readonly got: Cents }[];
}

export interface OurProblems {
  /** Locks the report. */
  carriedByShop(reportId: string): Promise<CarriedByShop>;
  /** From now on we carry it: the refunds, the new bags and the report say so. */
  carryInstead(reportId: string, carried: CarriedByShop): Promise<void>;
  settle(
    reportId: string,
    o: {
      readonly shopWasRight: boolean;
      readonly text: string;
      readonly back: Cents;
      readonly by: string;
      readonly at: Date;
    },
  ): Promise<void>;
  /** Somebody of us spoke with this customer. False: somebody did before. */
  spokeWith(reportId: string, at: Date): Promise<boolean>;
  closeStop(id: string, o: { readonly cause: string; readonly by: string; readonly at: Date }): Promise<void>;
  toldAuthority(id: string, at: Date): Promise<boolean>;
}

export interface OurProblemsDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

const lineOf = (text: string, field: string): string => {
  const line = text.trim();
  if (line.length < 3) throw new Refused("invalid_request", { field });
  return line;
};

/**
 * What this problem took from the shop comes back with the next payout, and we carry it. Everything is read from the books,
 * so it is what was taken, and not what a rule of today would take.
 */
async function carryInstead(tx: Tx, order: OrderRecord, reportId: string, now: Date): Promise<Cents> {
  const carried = await tx.ourProblems.carriedByShop(reportId);
  const about = { roasteryId: order.shop.id, checkoutId: order.checkoutId, memo: reportId, at: now };
  let back = 0;
  const write = async (orderId: string, entry: ReturnType<typeof onUsInstead>) => {
    back -= entry.lines.find((l) => l.account === "roastery_payable")?.amount ?? 0;
    await tx.books.write(entry, { ...about, orderId });
  };
  for (const r of carried.refunds) {
    await write(r.orderId, onUsInstead(await tx.books.entries({ ref: r.id, kinds: ["refund", "new_bag"] })));
  }
  for (const bag of carried.newBags) {
    await write(bag.orderId, newBagOnUs(bag.price, bag.got));
    const labels = await tx.books.entries({ orderId: bag.orderId, kinds: ["label", "label_cancelled"] });
    await write(bag.orderId, onUsInstead(labels));
  }
  await tx.ourProblems.carryInstead(reportId, carried);
  return back as Cents;
}

/** One of us read both sides (docs/PROBLEMS.md, part 5). The customer's answer stays. Only who pays can change. */
export const makeSettleDisagreement =
  ({ unit, clock }: OurProblemsDeps) =>
  (
    us: Us,
    reportId: string,
    o: { readonly shopWasRight: boolean; readonly text: string },
  ): Promise<{ readonly backCents: number }> =>
    unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const text = lineOf(o.text, "text");
      const { report, order } = await reportAndOrder(tx, reportId);
      if (!report.disagreedAt) throw new Refused("too_late", { why: "nobody_disagreed" });
      // While somebody still decides it for the customer, that decision says who pays.
      const { is } = reportForUs(report);
      if (is !== "disagreed") throw new Refused("changed_meanwhile", { is });
      const back = o.shopWasRight ? await carryInstead(tx, order, reportId, now) : (0 as Cents);
      await tx.ourProblems.settle(reportId, {
        shopWasRight: o.shopWasRight,
        text,
        back,
        by: us.email,
        at: now,
      });
      await tx.outbox.add({
        kind: "email",
        email: "both_sides_read",
        about: { orderId: order.id, reportId },
      });
      await tx.ourLog.write({
        by: us.email,
        what: "disagreement_settled",
        about: { kind: "order", id: order.number },
        after: { shopWasRight: o.shopWasRight, cents: back },
        because: text,
        at: now,
      });
      return { backCents: back };
    });

// ---- A roast that nobody should drink -------------------------------------------------------------------

export type StopCall = "customer" | "shop" | "authority";

export function makeOurStops({ unit, clock }: OurProblemsDeps) {
  const log = (
    tx: Tx,
    us: Us,
    stopId: string,
    what: "batch_told" | "batch_reopened" | "batch_closed" | "called",
    more: { readonly after?: Readonly<Record<string, unknown>>; readonly because?: string } = {},
  ) =>
    tx.ourLog.write({
      by: us.email,
      what,
      about: { kind: "batch", id: stopId },
      ...more,
      at: clock.now(),
    });

  return {
    /** "Tell 3 people now". */
    tell: (us: Us, stopId: string, message: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const text = lineOf(message, "message");
        const stop = await tx.stops.get(stopId);
        if (stop.reopenedAt) throw new Refused("too_late");
        if (stop.toldAt) throw new Refused("changed_meanwhile");
        const [shop] = await tx.shopping.shops([stop.shopId]);
        if (!shop) throw new NotFound("roastery");
        await tellPeople(tx, stop, shop, text, clock.now());
        await log(tx, us, stopId, "batch_told", { because: text.slice(0, 500) });
      }),

    /** "It was a mistake". Bags do not come back by themselves: the shop counts them again. */
    reopen: (us: Us, stopId: string, because: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const why = lineOf(because, "because");
        const stop = await tx.stops.get(stopId);
        if (stop.reopenedAt) throw new Refused("changed_meanwhile");
        await takeStopBack(tx, stop, clock.now());
        await log(tx, us, stopId, "batch_reopened", { because: why });
      }),

    /** The cause is found. The warning stays on the page of the shop for its thirty days. */
    close: (us: Us, stopId: string, cause: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const why = lineOf(cause, "cause");
        const stop = await tx.stops.get(stopId);
        // Nobody should be able to close what people have not heard of yet.
        if (!stop.toldAt) throw new Refused("too_late", { why: "not_told" });
        await tx.ourProblems.closeStop(stopId, { cause: why, by: us.email, at: clock.now() });
        await log(tx, us, stopId, "batch_closed", { because: why });
      }),

    /** Somebody wrote about a bag, and one of us does not wait: the whole roast is taken off sale, and people hear it. */
    fromReport: (
      us: Us,
      reportId: string,
      o: { readonly kind: StopKind; readonly message: string },
    ): Promise<{ readonly stopId: string }> =>
      unit.run(SYSTEM, async (tx) => {
        const message = lineOf(o.message, "message");
        const { order, affected } = await reportAndOrder(tx, reportId);
        const { item } = affected;
        if (!item?.roastedOn) throw new Refused("too_late", { why: "no_roast" });
        const stops = await stopBag(tx, item, {
          shop: order.shop,
          kind: o.kind,
          by: "us",
          actor: us.email,
          message,
          now: clock.now(),
        });
        for (const s of stops) await log(tx, us, s.id, "batch_told", { because: message.slice(0, 500) });
        return { stopId: stops[0]?.id ?? "" };
      }),

    /** A call that one of us made: to who found it, to the shop. Or the shop told the health department. */
    called: (us: Us, stopId: string, who: StopCall, reportId: string | null): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        await tx.stops.get(stopId);
        if (who === "customer" && reportId) await tx.ourProblems.spokeWith(reportId, at);
        if (who === "authority" && !(await tx.ourProblems.toldAuthority(stopId, at))) return;
        await log(tx, us, stopId, "called", { after: { who } });
      }),
  };
}
