import { labelBought } from "../../books/entries";
import { leftLate, mailTakesIt, mayChooseFrom } from "../../orders/arrival";
import { type BoxMeans, whatItMeans } from "../../orders/box-news";
import { returnOptions } from "../../orders/choices";
import type { BoxNews, ShippingLabels } from "../../ports/shipping-labels";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { type BoxSize, boxOf, boxSize, type OwnBox, sizeFor, USUAL_BOXES } from "../../pricing/parcel";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import type { PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { addressOf } from "../menu";
import { oneByOne } from "../one-by-one";
import { endIfSettled } from "../problems/solve";
import type { OrderRecord, Tx } from "../tx";
import { withoutTheMissing, withoutTheStopped } from "./choose";
import { askCustomer } from "./clock";
import { staysInTheShop } from "./held";
import { aboutLabel, giveLabelBack } from "./label-back";
import { may } from "./may";
import { isWithTheBank, openLines } from "./money-back";
import {
  arrivesAt,
  becomeParcel,
  eveningOf,
  planFromOffers,
  secondPostageBack,
  waitAtTheShop,
  wishIn,
} from "./moving";
import { isAsked } from "./one-trip";
import { hasJustSaidWait } from "./questions";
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
  readonly size: BoxSize;
  readonly paidBy: "customer" | "roastery" | "platform";
  /** Their number for this box. It is there before the label is bought. */
  readonly labelRef: string | null;
  readonly tracking: string | null;
  readonly expectedOn: PlainDate | null;
  readonly postage: Cents;
  readonly scannedAt: Date | null;
  /** Somebody pressed "Print". */
  readonly askedAt: Date;
}

/**
 * "Print 3 labels" (Web 7.12). The rows come first, so two taps never buy two labels, and when the label service is
 * silent we know what to ask for again. `grams`: the shop weighed the box. `measured`: the boxes it takes, if it typed something.
 */
export const makePrintLabels =
  ({ unit, clock }: Omit<BoxDeps, "labels">) =>
  (
    m: Member,
    boxes: readonly { readonly number: string; readonly grams: number | null }[],
    measured: readonly OwnBox[] = [],
  ): Promise<{ readonly boxIds: readonly string[] }> =>
    unit.run({ kind: "user", userId: m.userId }, async (tx) => {
      const now = clock.now();
      const own = await ownBoxes(tx, m, measured, now);
      const ids: string[] = [];
      for (const { number, grams } of boxes) {
        const order = await orderAt(tx, m, number);
        if (
          order.fulfillment !== "shipping" ||
          !["placed", "scheduled", "roasted", "ready", "expired"].includes(order.status)
        ) {
          throw new Refused("too_late", { status: order.status });
        }
        // An owner who tries it out does not wait for the day of the roast.
        if (!order.isTest && order.changeUntil && order.changeUntil > now)
          throw new Refused("too_late", { why: "still_open" });
        // With two coffees the box goes without the stopped one, and without the one that nobody could make. Asked once: a roast can be stopped while
        // somebody prints.
        const held = await tx.stops.heldBack(order.id);
        const goes = order.items.filter((i) => !held.includes(i.id));
        if (goes.length === 0) throw new Refused("too_late", { why: "batch_stopped" });
        const open = await tx.boxes.openOf(order.id);
        if (open) {
          ids.push(open.id);
          continue;
        }
        const paid = await postageLeftFor(tx, order.id);
        const there = goes.filter((i) => !isAsked(i));
        const weight = grams ?? boxOf(there.length > 0 ? there : goes).grams;
        const { id } = await tx.boxes.add({
          orderId: order.id,
          grams: weight,
          size: sizeFor(own, weight),
          paidBy: paid > 0 ? "customer" : (order.labelOn ?? order.newBag?.on ?? "roastery"),
          at: now,
        });
        ids.push(id);
        await tx.outbox.add({ kind: "label", about: { shipmentId: id } });
      }
      return { boxIds: ids };
    });

/** The boxes of this shop. What it types now stays for the next time, and what such a box costs is asked again. */
async function ownBoxes(
  tx: Tx,
  m: Member,
  measured: readonly OwnBox[],
  now: Date,
): Promise<readonly OwnBox[]> {
  for (const { upToGrams, length, width, height } of measured) {
    const size = boxSize([length, width, height]);
    if (!size || !USUAL_BOXES.some((b) => b.upToGrams === upToGrams)) {
      throw new Refused("invalid_request", { field: "size", upToGrams });
    }
    await tx.boxes.keepSize({ shopId: m.shopId, box: { upToGrams, ...size }, by: m.userId, at: now });
  }
  if (measured.length > 0) await tx.outbox.add({ kind: "postage", about: { shopId: m.shopId } });
  return tx.boxes.sizesOf(m.shopId);
}

/** What the customer has paid for the next label of this order. */
const postageLeftFor = async (tx: Tx, orderId: string): Promise<Cents> =>
  (await tx.boxes.postageLeft([orderId])).get(orderId) ?? cents(0);

/** Longer than this nobody waits beside the printer. */
const LATE_LABEL_MS = 5 * 60_000;

/** The label of a test order has "Test" on it. No company that sells postage ever hears of it (`packages/backend/src/test-labels.ts`). */
export const TEST_LABEL = "test_";

/** The price of a label, on whoever pays it. */
async function bookLabel(
  tx: Tx,
  order: OrderRecord,
  box: Pick<BoxRecord, "id" | "paidBy">,
  price: Cents,
  now: Date,
): Promise<void> {
  const paidByCustomer = box.paidBy === "customer" ? await postageLeftFor(tx, order.id) : cents(0);
  const restIsOn = box.paidBy === "roastery" ? "roastery" : "platform";
  await tx.books.write(labelBought({ price, paidByCustomer, restIsOn }), aboutLabel(order, box.id, now));
}

/**
 * The worker's part. First the service hears about the box, and we keep its number. Only then the label is bought, by that number: if the
 * line breaks in between, the next try asks for the same one, and nobody buys two.
 */
export const makeBuyLabel =
  ({ unit, clock, labels }: BoxDeps) =>
  async (boxId: string): Promise<void> => {
    const { box, order, on } = await unit.run(SYSTEM, async (tx) => {
      const b = await tx.boxes.get(boxId);
      const o = await tx.orders.get({ id: b.orderId });
      const local = localTime(clock.now(), o.shop.timeZone);
      const day = mailTakesIt(local, o.shop.mailComesAt, await tx.shopping.mailHolidays(local.day));
      return { box: b, order: o, on: day === local.day ? null : day };
    });
    // It was called off while we asked for it, and then our program stopped. Whether it is paid only they know.
    if (box.status === "cancelled" && box.labelRef && !box.tracking) return labels.cancel(box.labelRef);
    if (box.status !== "buying" || !order.shipTo) return;
    let ref = box.labelRef;
    if (!ref) {
      const theirs = order.isTest
        ? `${TEST_LABEL}${box.id}`
        : await labels.prepare({
            from: addressOf(order.shop),
            to: order.shipTo,
            parcel: { grams: box.grams, size: box.size },
            reference: order.number,
            on,
          });
      ref = await unit.run(SYSTEM, (tx) => tx.boxes.prepared(box.id, theirs));
    }
    const label = await labels.buy(ref);
    await unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      if (!(await tx.boxes.bought(box.id, label, now))) {
        // Nobody wants it anymore. It was called off while the service was asked.
        const is = await tx.boxes.get(box.id);
        if (is.status === "cancelled") await tx.outbox.add({ kind: "label_back", about: { ref: label.ref } });
        return;
      }
      await tx.orders.note(order.id, "label_printed", now, system);
      if (!order.isTest) await bookLabel(tx, order, box, label.price, now);
      if (now.getTime() - box.askedAt.getTime() < LATE_LABEL_MS) return;
      // One letter for all labels of the same press. The others come in the next seconds.
      const about = { orderId: order.id, asked: box.askedAt.toISOString() };
      const inAMinute = new Date(now.getTime() + 60_000);
      await tx.outbox.add({ kind: "email", email: "labels_ready", about }, inAMinute);
    });
  };

/** "Cancel this label", by the shop. */
export const makeCancelLabel =
  ({ unit, clock }: Omit<BoxDeps, "labels">) =>
  async (m: Member, number: string): Promise<void> => {
    const { id } = await unit.look({ kind: "user", userId: m.userId }, (tx) => orderAt(tx, m, number));
    await unit.run(SYSTEM, async (tx) => {
      const order = await tx.orders.get({ id });
      const by = { kind: "roastery_member", userId: m.userId } as const;
      if (!(await giveLabelBack(tx, order, by, clock.now()))) throw new Refused("too_late");
    });
  };

/** The worker's part of it. If the mail has seen this label, the box went with it all the same, and nothing comes back for it. */
export const makeRefundLabel = (deps: BoxDeps) => {
  const heard = makeBoxNews(deps);
  return async (ref: string): Promise<void> => {
    const news = await deps.labels.look(ref);
    if (news && news.kind !== "other") return heard(news);
    await deps.labels.cancel(ref);
  };
};

/** What the mail says about a box. The same news twice changes nothing. */
export const makeBoxNews =
  ({ unit, clock }: Omit<BoxDeps, "labels">) =>
  (heard: BoxNews): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      if (!(await tx.once(`box:${heard.eventId}`))) return;
      const box = await tx.boxes.byTracking(heard.trackingNumber);
      // At its end nothing new comes. A box that came back is with the shop, and another label may be on it by now.
      if (!box || box.status === "delivered" || box.status === "returned") return;
      const now = clock.now();
      const order = await tx.orders.get({ id: box.orderId });
      const news = await withADay(tx, order, box, heard);
      const means = whatItMeans(
        news,
        { isReturning: box.status === "returning", expectedOn: box.expectedOn },
        {
          promisedUntil: order.arrives?.until ?? null,
          from: order.shop.postalCode,
          to: order.shipTo?.postalCode ?? null,
        },
      );
      if (box.status === "cancelled" && !(await wentAllTheSame(tx, order, box, means, now))) return;
      await tx.boxes.heard(box.id, means, news);
      await tx.boxes.heardOf(box.id, now);
      const it = { tx, order, box, news, now };
      // The money went back while the box was in a mailbox, another bag goes out instead, or they pick it up by now.
      const isOver = order.status === "cancelled" || order.status === "refunded";
      if (isOver || order.fulfillment === "pickup" || order.neverLeft) await travelsForNobody(it, means);
      else if (means !== "other") await AFTER[means](it);
    });

/** One piece of news, with the box and the order as they stood before it. */
interface Heard {
  readonly tx: Tx;
  readonly order: OrderRecord;
  readonly box: BoxRecord;
  readonly news: BoxNews;
  readonly now: Date;
}
const mail = ({ tx, order, box }: Heard, email: string, about: Record<string, string> = {}) =>
  tx.outbox.add({ kind: "email", email, about: { orderId: order.id, boxId: box.id, ...about } });

/** It travels all the same, so the history says where it is, and nothing else happens. */
async function travelsForNobody(it: Heard, means: ReturnType<typeof whatItMeans>): Promise<void> {
  const { tx, order, box, news } = it;
  const isFirst = means !== "other" && box.scannedAt === null;
  const isEnd = means === "delivered" || means === "returned";
  if (isFirst) await tx.orders.note(order.id, "shipped", news.at, system);
  if (isEnd) await tx.orders.note(order.id, means, news.at, system);
  if (isFirst && means !== "returned") await leftAllTheSame(it);
  // They have read it days ago. Now the box stands at their door.
  if (means === "delivered") {
    const stop = await tx.stops.whyHeldBack(order.id);
    if (stop?.kind === "safety" && !stop.isFineAgain) await mail(it, "delivered");
  }
}

/**
 * Its roast was stopped, and the mail had it before the shop could keep it. They have read that the bag stays there, or that another one comes. So
 * whoever finds a box at the door has to know what is in it. True: then the usual letters about a box do not go out.
 */
async function leftAllTheSame(it: Heard): Promise<boolean> {
  const { tx, order, box } = it;
  const stop = await tx.stops.whyHeldBack(order.id);
  if (!stop || stop.isFineAgain) return false;
  const isAll = await staysInTheShop(tx, order);
  // With two coffees the shop takes the stopped one out, if it knew of it when it printed the label.
  if (isAll || (stop.kind === "safety" && box.askedAt < stop.stoppedAt))
    await mail(it, "left_all_the_same", { stopId: stop.stopId });
  return isAll;
}

/** The mail has it. True: the letter that it is on its way goes out with this news. */
async function scanned(it: Heard): Promise<boolean> {
  const { tx, order, box, news, now } = it;
  if (order.status === "shipped" || order.status === "fulfilled") return false;
  const sent = await withoutTheStopped(tx, await withoutTheMissing(tx, order, now), now, box.askedAt);
  const to = may(sent, "scan", "clock", now);
  await tx.orders.step(sent, { to, event: "shipped", at: news.at, by: system });
  if (!order.isTest) await tx.orders.release(order.id, news.at);
  await tx.choices.close(order.id, "outdated", now);
  if (await leftAllTheSame(it)) return true;
  await mail(it, "shipped");
  // Their friend has told us where it goes, so they hear it as well. A surprise stays one.
  if (order.gift?.answeredBy === "friend") await mail(it, "gift_shipped");
  return true;
}

async function isLate(it: Heard): Promise<void> {
  const { tx, order, box, news, now } = it;
  const isFirst = await scanned(it);
  // Every scan names the new day again. We say it once, and at the start the letter that it is on its way says it.
  const day = news.expectedOn ?? box.expectedOn;
  if (!day || !(await tx.once(`box_late:${box.id}:${day}`))) return;
  await tx.orders.note(order.id, "late", now, system, day);
  if (!isFirst && (await isWaitedFor(tx, order))) await mail(it, "box_late", { on: day });
}

async function isDelivered(it: Heard): Promise<void> {
  const { tx, order, news, now } = it;
  await scanned(it);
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
  // It was on its way back, they had paid for a second way, and here it is.
  if (it.box.status === "returning" && (await secondPostageBack(tx, again, "not_arrived", now)))
    await tx.outbox.add({
      kind: "email",
      email: "refund",
      about: { orderId: order.id, because: "came_after_all" },
    });
  await mail(it, "delivered");
}

async function goesBack(it: Heard): Promise<void> {
  const { tx, order, box, news, now } = it;
  // Each scan on the way back says it again. They were asked, and may have answered by now.
  if (box.status === "returning") return;
  await scanned(it);
  const again = await tx.orders.get({ id: order.id });
  if (again.status !== "shipped" || (await tx.choices.openOf(order.id))) return;
  // They have another bag for it, or their money. Nobody has to say where this one goes.
  if (await isWaitedFor(tx, again)) await askAboutReturn(tx, again, box.id, news.note, now);
}

async function isBackAtTheShop({ tx, order, box, news, now }: Heard): Promise<void> {
  const again = await tx.orders.get({ id: order.id });
  if (again.status !== "shipped") return;
  await tx.orders.step(again, {
    to: may(again, "return_to_roastery", "clock", now),
    event: "returned",
    at: news.at,
    by: system,
  });
  if (openLines(again.items).length > 0) await goOnAfterReturn(tx, order.id, box.id, news.note, now);
  else await endIfSettled(tx, await tx.orders.get({ id: order.id }), [], "problem_decided", now);
}

const AFTER = {
  moving: scanned,
  late: isLate,
  delivered: isDelivered,
  returning: goesBack,
  returned: isBackAtTheShop,
} as const;

/**
 * The shop gave it to the mail days later than planned, and the mail names no day. Then the days that we had promised cannot be, and ours are counted
 * from the day on which it left.
 */
async function withADay(tx: Tx, order: OrderRecord, box: BoxRecord, news: BoxNews): Promise<BoxNews> {
  if (box.scannedAt !== null || news.kind !== "moving" || news.expectedOn !== null || !order.arrives)
    return news;
  const zone = order.shop.timeZone;
  if (!leftLate(order.leavesOn, news.at, zone)) return news;
  return { ...news, expectedOn: (await arrivesAt(tx, order, localTime(news.at, zone).day)).until };
}

/** Somebody waits for this box. Not if they have another bag for it or their money, or if nobody should drink what is in it. */
const isWaitedFor = async (tx: Tx, order: OrderRecord): Promise<boolean> =>
  openLines(order.items).length > 0 && !(await staysInTheShop(tx, order));

/**
 * It is late, and they have another bag for it. If it still turns up, it is theirs, but nobody waits for it. It could stay "on its way" for ever, so it
 * goes to the orders that are over.
 */
export const isGivenUp = (order: OrderRecord, now: Date): boolean =>
  order.status === "shipped" &&
  order.arrives !== null &&
  localTime(now, order.shop.timeZone).day > order.arrives.until &&
  openLines(order.items).length === 0;

/** So long a box may be silent before we ask how it stands. */
const SILENT_HOURS = 24;
/** If nobody has answered for so long, it is the service that sleeps, and no box counts as late (FLOWS.md, part 6). */
const UNKNOWN_HOURS = 48;

/**
 * The mail tells us by itself. What did not reach us we ask for: each box that was silent for a day, once a day. A label that was called off,
 * too: if it was used all the same, nothing comes back for it.
 */
export const makeAskAboutSilentBoxes = (deps: BoxDeps) => {
  const { unit, clock, labels } = deps;
  const heard = makeBoxNews(deps);
  return async (): Promise<number> => {
    const now = clock.now();
    const since = new Date(now.getTime() - SILENT_HOURS * 3_600_000);
    const silent = await unit.run(SYSTEM, (tx) => tx.boxes.silentSince(since));
    return oneByOne(silent, async ({ id, ref }) => {
      const news = await labels.look(ref);
      await unit.run(SYSTEM, (tx) => tx.boxes.heardOf(id, now));
      if (!news) return 0;
      await heard(news);
      return 1;
    });
  };
};

/**
 * A label was called off, and the box went with it all the same. Then this one counts, its price too, and one that was printed instead goes
 * back. False: nothing has moved. Or the other one is on its way or there: then two boxes went, the order follows that one, and nothing
 * comes back for this label.
 */
async function wentAllTheSame(
  tx: Tx,
  order: OrderRecord,
  box: BoxRecord,
  means: BoxMeans,
  now: Date,
): Promise<boolean> {
  if (means === "other") return false;
  const isThere = (await tx.boxes.last(order.id))?.status === "delivered";
  const other = await tx.boxes.openOf(order.id);
  if (isThere || (other && !(await giveLabelBack(tx, order, system, now)))) {
    if (await tx.boxes.wentAnyway(box.id, now)) {
      await bookLabel(tx, order, box, box.postage, now);
      await tx.orders.note(order.id, "second_box", now, system);
    }
    return false;
  }
  await tx.boxes.countAgain(box.id);
  await bookLabel(tx, order, box, box.postage, now);
  return true;
}

const DAY_MS = 86_400_000;
/** So long they have to say where a box goes that is back. */
const inTwoDays = (order: OrderRecord, now: Date): Date =>
  eveningOf(localTime(new Date(now.getTime() + 2 * DAY_MS), order.shop.timeZone).day, order.shop.timeZone);

/** The mail brings it back, or has brought it. They say where it goes now. */
async function askAboutReturn(
  tx: Tx,
  order: OrderRecord,
  boxId: string,
  note: string | null,
  now: Date,
  isThere = false,
): Promise<void> {
  const theirs = faultOfTheMail(note);
  await askCustomer(tx, order, "returned", now, {
    offers: { fault: theirs ? "carrier" : "address", note: note ?? "" },
    options: returnOptions(order.shop, theirs),
    answerBy: inTwoDays(order, now),
  });
  const about = { orderId: order.id, boxId, ...(isThere ? { isThere: "yes" } : {}) };
  await tx.outbox.add({ kind: "email", email: "box_back", about });
}

/** The box is at the shop again. What the customer chose on the way happens now. Otherwise they have two more days. */
async function goOnAfterReturn(
  tx: Tx,
  orderId: string,
  boxId: string,
  note: string | null,
  now: Date,
): Promise<void> {
  const order = await tx.orders.get({ id: orderId });
  const open = await tx.choices.openOf(orderId);
  if (open?.kind === "returned") {
    const { options, offers } = open;
    await tx.choices.change(open.id, { options, offers, answerBy: inTwoDays(order, now) });
    return;
  }
  const last = await tx.choices.last(orderId);
  const plan = last?.kind === "returned" ? planFromOffers(last.offers) : null;
  if (!plan) {
    // The mail had not told us that it goes back, or it counted as lost, and here it is.
    await tx.choices.close(orderId, "outdated", now);
    if (await isWaitedFor(tx, order)) await askAboutReturn(tx, order, boxId, note, now, true);
    return;
  }
  // Its roast was stopped since then. It stays in the shop whatever they had wished for it, and they choose about that stop.
  const stays = await staysInTheShop(tx, order);
  if (stays && (await secondPostageBack(tx, order, "batch_stopped", now)))
    await tx.outbox.add({ kind: "email", email: "refund", about: { orderId, because: "postage" } });
  if (stays || plan.option === "pick_up" || !plan.shipTo)
    await waitAtTheShop(tx, order, { kind: "system" }, now);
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

/** A box that has been on its way back for so long is lost, too **(proposed)**. Its customer cannot wait for the day on which it is there. */
const LOST_GOING_BACK_DAYS = 14;

/**
 * The mail was to bring it back to the shop, and has lost it. What they had wished for this box is void, and postage that they paid for a second
 * way goes back. True: they are asked what they want instead, like about any lost box.
 */
async function lostGoingBack(
  tx: Tx,
  order: OrderRecord,
  asked: { readonly askedAt: Date },
  now: Date,
): Promise<boolean> {
  if (now.getTime() - asked.askedAt.getTime() < LOST_GOING_BACK_DAYS * DAY_MS) return false;
  await tx.choices.close(order.id, "outdated", now);
  await secondPostageBack(tx, order, "not_arrived", now);
  return true;
}

/** Boxes that are three days behind the last day we had promised: the customer chooses (Web 3.37). */
export const makeAskAboutLateBoxes =
  ({ unit, clock }: Omit<BoxDeps, "labels">) =>
  async (): Promise<number> => {
    const now = clock.now();
    const known = new Date(now.getTime() - UNKNOWN_HOURS * 3_600_000);
    const moving = await unit.run(SYSTEM, (tx) => tx.boxes.onTheWay(known));
    return oneByOne(moving, (orderId) =>
      unit.run(SYSTEM, async (tx) => {
        const order = await tx.orders.get({ id: orderId });
        if (order.status !== "shipped" || !order.arrives) return 0;
        const today = localTime(now, order.shop.timeZone).day;
        if (today < mayChooseFrom(order.arrives, order.shop.market.parcelLateDays)) return 0;
        const before = await tx.choices.last(order.id);
        if (before?.kind === "returned") {
          if (!(await lostGoingBack(tx, order, before, now))) return 0;
        } else if (await tx.choices.openOf(order.id)) return 0;
        if (before?.kind === "late" && hasJustSaidWait(before, now)) return 0;
        // Nothing can be offered while their bank decides about the money.
        if (!(await isWaitedFor(tx, order)) || (await isWithTheBank(tx, order))) return 0;
        const goesBack = (await tx.boxes.last(order.id))?.status === "returning";
        // A new bag goes to the address that they have named for the way back.
        await askCustomer(tx, order, "late", now, { offers: wishIn(before?.offers ?? {}) });
        await tx.outbox.add({
          kind: "email",
          email: "box_late",
          about: {
            orderId: order.id,
            choose: "yes",
            at: now.toISOString(),
            ...(goesBack ? { goesBack: "yes" } : {}),
          },
        });
        return 1;
      }),
    );
  };
