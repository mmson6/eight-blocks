import { labelBought, reversed } from "../../books/entries";
import { mayChooseFrom } from "../../orders/arrival";
import { choiceOptions } from "../../orders/choices";
import type { BoxNews, ShippingLabels } from "../../ports/shipping-labels";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { boxOf } from "../../pricing/parcel";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import type { PlainDate } from "../../shared/plain-date";
import { ChangedMeanwhile, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { addressOf } from "../menu";
import { oneByOne } from "../one-by-one";
import type { Tx } from "../tx";
import { askCustomer } from "./clock";
import { may } from "./may";
import { becomeParcel, eveningOf, planFromOffers, waitAtTheShop } from "./moving";
import { type Member, orderAt } from "./shop";

// Boxes: a label is bought, the mail scans it, brings it, or brings it back.

export interface BoxDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly labels: ShippingLabels;
}
const system = { kind: "system" } as const;

export interface BoxRecord {
  readonly id: string;
  readonly orderId: string;
  readonly status:
    | "buying"
    | "label"
    | "in_transit"
    | "late"
    | "delivered"
    | "returning"
    | "returned"
    | "cancelled";
  readonly grams: number;
  readonly paidBy: "customer" | "roastery" | "platform";
  readonly labelRef: string | null;
  readonly tracking: string | null;
  readonly expectedOn: PlainDate | null;
  readonly postage: Cents;
  readonly scannedAt: Date | null;
}

/**
 * "Print 3 labels" (Web 7.12). The rows come first, so two taps never buy two labels, and when the label service is
 * silent we know what to ask for again. `grams`: the shop weighed the box.
 */
export const makePrintLabels =
  ({ unit, clock }: Omit<BoxDeps, "labels">) =>
  (
    m: Member,
    boxes: readonly { readonly number: string; readonly grams: number | null }[],
  ): Promise<{ readonly boxIds: readonly string[] }> =>
    unit.run({ kind: "user", userId: m.userId }, async (tx) => {
      const now = clock.now();
      const ids: string[] = [];
      for (const { number, grams } of boxes) {
        const order = await orderAt(tx, m, number);
        if (
          order.fulfillment !== "shipping" ||
          !["placed", "scheduled", "roasted", "ready", "expired"].includes(order.status)
        ) {
          throw new Refused("too_late", { status: order.status });
        }
        if (order.changeUntil && order.changeUntil > now)
          throw new Refused("too_late", { why: "still_open" });
        if (order.isTest) throw new Refused("invalid_request", { why: "test_order" });
        const open = await tx.boxes.openOf(order.id);
        if (open) {
          ids.push(open.id);
          continue;
        }
        const paid = await postageLeftFor(tx, order.id);
        const { id } = await tx.boxes.add({
          orderId: order.id,
          grams: grams ?? boxOf(order.items).grams,
          paidBy: paid > 0 ? "customer" : (order.labelOn ?? order.newBag?.on ?? "roastery"),
          at: now,
        });
        ids.push(id);
        await tx.outbox.add({ kind: "label", about: { shipmentId: id } });
      }
      return { boxIds: ids };
    });

/** What the customer has paid for the next label of this order. */
const postageLeftFor = async (tx: Tx, orderId: string): Promise<Cents> =>
  (await tx.boxes.postageLeft([orderId])).get(orderId) ?? cents(0);

/** The worker's part. If the service is silent, the row stays "buying" and it is asked again with the same key. */
export const makeBuyLabel =
  ({ unit, clock, labels }: BoxDeps) =>
  async (boxId: string): Promise<void> => {
    const { box, order } = await unit.run(SYSTEM, async (tx) => {
      const b = await tx.boxes.get(boxId);
      return { box: b, order: await tx.orders.get({ id: b.orderId }) };
    });
    if (box.status !== "buying" || !order.shipTo) return;
    const label = await labels.buy({
      key: box.id,
      from: addressOf(order.shop),
      to: order.shipTo,
      grams: box.grams,
      reference: order.number,
    });
    await unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const paidByCustomer = await postageLeftFor(tx, order.id);
      await tx.boxes.bought(box.id, label, now);
      await tx.orders.note(order.id, "label_printed", now, system);
      await tx.books.write(
        labelBought({
          price: label.price,
          paidByCustomer: box.paidBy === "customer" ? paidByCustomer : cents(0),
          restIsOn: box.paidBy === "roastery" ? "roastery" : "platform",
        }),
        { roasteryId: order.shop.id, orderId: order.id, checkoutId: order.checkoutId, at: now },
      );
    });
  };

/** A label that was not used gives its price back. */
export function makeCancelLabel({ unit, clock, labels }: BoxDeps) {
  return async (m: Member, number: string): Promise<void> => {
    const { box } = await unit.run({ kind: "user", userId: m.userId }, async (tx) => {
      const order = await orderAt(tx, m, number);
      const open = await tx.boxes.openOf(order.id);
      if (!open || (open.status !== "label" && open.status !== "buying")) throw new Refused("too_late");
      return { box: open };
    });
    if (box.labelRef) await labels.cancel(box.labelRef);
    await unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const order = await tx.orders.get({ id: box.orderId });
      if (!(await tx.boxes.cancelled(box.id))) throw new ChangedMeanwhile(number);
      await tx.orders.note(order.id, "label_cancelled", now, { kind: "roastery_member", userId: m.userId });
      if (box.labelRef) {
        const entry = labelBought({
          price: box.postage,
          paidByCustomer: box.paidBy === "customer" ? await postageLeftFor(tx, order.id) : cents(0),
          restIsOn: box.paidBy === "roastery" ? "roastery" : "platform",
        });
        await tx.books.write(reversed(entry, "label_cancelled"), {
          roasteryId: order.shop.id,
          orderId: order.id,
          checkoutId: order.checkoutId,
          at: now,
        });
      }
    });
  };
}

/** What the mail says about a box. The same news twice changes nothing. */
export const makeBoxNews =
  ({ unit, clock }: Omit<BoxDeps, "labels">) =>
  (news: BoxNews): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      if (!(await tx.once(`box:${news.eventId}`))) return;
      const box = await tx.boxes.byTracking(news.trackingNumber);
      if (!box) return;
      const now = clock.now();
      const order = await tx.orders.get({ id: box.orderId });
      const mail = (email: string, about: Record<string, string> = {}) =>
        tx.outbox.add({ kind: "email", email, about: { orderId: order.id, boxId: box.id, ...about } });
      await tx.boxes.heard(box.id, news);

      // The money went back while the box was in a mailbox. It travels all the same, so the history says where it is, and nothing else
      // happens.
      if (order.status === "cancelled" || order.status === "refunded") {
        const event =
          news.kind === "delivered" || news.kind === "returned"
            ? news.kind
            : news.kind !== "other" && box.scannedAt === null
              ? "shipped"
              : null;
        if (event) await tx.orders.note(order.id, event, news.at, system);
        return;
      }

      const scanned = async () => {
        if (order.status === "shipped" || order.status === "fulfilled") return;
        const to = may(order, "scan", "clock", now);
        await tx.orders.step(order, { to, event: "shipped", at: news.at, by: system });
        if (!order.isTest) await tx.orders.release(order.id, news.at);
        await tx.choices.close(order.id, "outdated", now);
        await mail("shipped");
        // Their friend has told us where it goes, so they hear it as well. A surprise stays one.
        if (order.gift?.answeredBy === "friend") await mail("gift_shipped");
      };

      switch (news.kind) {
        case "scanned":
        case "moving":
          await scanned();
          return;
        case "late": {
          await scanned();
          if (news.expectedOn && order.arrives && news.expectedOn > order.arrives.until) {
            await tx.orders.note(order.id, "late", now, system, news.expectedOn);
            await mail("box_late", { on: news.expectedOn });
          }
          return;
        }
        case "delivered": {
          await scanned();
          const again = await tx.orders.get({ id: order.id });
          if (again.status !== "shipped") return;
          await tx.orders.step(again, {
            to: may(again, "deliver", "clock", now),
            event: "delivered",
            at: news.at,
            by: system,
            ...(news.note ? { note: news.note } : {}),
            change: { fulfilledAt: news.at },
          });
          await tx.choices.close(order.id, "outdated", now);
          await mail("delivered");
          return;
        }
        case "returning": {
          await scanned();
          const again = await tx.orders.get({ id: order.id });
          if (again.status !== "shipped" || (await tx.choices.openOf(order.id))) return;
          const theirs = faultOfTheMail(news.note);
          const inTwoDays = localTime(new Date(now.getTime() + 2 * 86_400_000), order.shop.timeZone).day;
          await askCustomer(tx, again, "returned", now, {
            offers: { fault: theirs ? "carrier" : "address", note: news.note ?? "" },
            options: choiceOptions("returned", theirs),
            answerBy: eveningOf(inTwoDays, order.shop.timeZone),
          });
          await mail("box_back");
          return;
        }
        case "returned": {
          const again = await tx.orders.get({ id: order.id });
          if (again.status !== "shipped") return;
          await tx.orders.step(again, {
            to: may(again, "return_to_roastery", "clock", now),
            event: "returned",
            at: news.at,
            by: system,
          });
          await goOnAfterReturn(tx, order.id, now);
          return;
        }
        case "other":
          return;
      }
    });

/** The box is at the shop again. What the customer chose on the way happens now. Otherwise they have two more days. */
async function goOnAfterReturn(tx: Tx, orderId: string, now: Date): Promise<void> {
  const order = await tx.orders.get({ id: orderId });
  const open = await tx.choices.openOf(orderId);
  if (open?.kind === "returned") {
    const inTwoDays = localTime(new Date(now.getTime() + 2 * 86_400_000), order.shop.timeZone).day;
    await tx.choices.change(open.id, {
      options: open.options,
      offers: open.offers,
      answerBy: eveningOf(inTwoDays, order.shop.timeZone),
    });
    return;
  }
  const last = await tx.choices.last(orderId);
  const plan = last?.kind === "returned" ? planFromOffers(last.offers) : null;
  if (!plan) return;
  if (plan.option === "pick_up" || !plan.shipTo) await waitAtTheShop(tx, order, { kind: "system" }, now);
  else {
    const labelOn = plan.paid ? null : "platform";
    await becomeParcel(tx, order, "send_again", plan.shipTo, { kind: "system" }, now, labelOn);
  }
}

/** Only then the customer pays no second postage. What the mail writes is a list of short sentences. */
const faultOfTheMail = (note: string | null): boolean =>
  !/address|unknown|insufficient|moved|no such|forward|apartment|unit|vacant|refused|unclaimed/i.test(
    note ?? "",
  );

/** Boxes that are three days behind the last day we had promised: the customer chooses (Web 3.37). */
export const makeAskAboutLateBoxes =
  ({ unit, clock }: Omit<BoxDeps, "labels">) =>
  async (): Promise<number> => {
    const now = clock.now();
    const moving = await unit.run(SYSTEM, (tx) => tx.boxes.onTheWay());
    return oneByOne(moving, (orderId) =>
      unit.run(SYSTEM, async (tx) => {
        const order = await tx.orders.get({ id: orderId });
        if (order.status !== "shipped" || !order.arrives) return 0;
        const today = localTime(now, order.shop.timeZone).day;
        if (today < mayChooseFrom(order.arrives, order.shop.market.parcelLateDays)) return 0;
        if (await tx.choices.openOf(order.id)) return 0;
        const before = await tx.choices.last(order.id);
        if (before?.kind === "returned") return 0;
        if (before?.kind === "late" && now.getTime() - (before.answeredAt?.getTime() ?? 0) < 4 * 86_400_000)
          return 0;
        await askCustomer(tx, order, "late", now);
        await tx.outbox.add({
          kind: "email",
          email: "box_late",
          about: { orderId: order.id, choose: "yes", at: now.toISOString() },
        });
        return 1;
      }),
    );
  };
