import { CHOICES, whenSilent } from "../../orders/choices";
import { wasOpen } from "../../orders/hold";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { firstOrderDiscount } from "../../pricing/first-order";
import { answerBy } from "../../problems/answer-by";
import { decideProblem, HANDLING, type Payer, type ProblemKind, type Remedy } from "../../problems/handling";
import { type ReportFacts, type ReportNow, type ReportStatus, reportNow } from "../../problems/report-now";
import { OFF, type Off, type Tip, tipsFor } from "../../problems/tips";
import type { Clock } from "../../shared/clock";
import { REPORT_WAITS_DAYS } from "../../shared/limits";
import { localTime } from "../../shared/local-time";
import type { Cents } from "../../shared/money";
import { addDays, daysBetween, nextWorkday, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { OUR_TIME_ZONE } from "../../shared/us";
import { SYSTEM, type Who } from "../../shared/who";
import { bestDays } from "../menu";
import { oneByOne } from "../one-by-one";
import { isOpenNow, ring } from "../orders/arrivals";
import { withoutTheMissing } from "../orders/choose";
import { byCustomer } from "../orders/customer";
import { giveDiscountBack, isWithTheBank } from "../orders/money-back";
import { eveningOf, isShopsDelay } from "../orders/moving";
import { shopAnswersBy } from "../orders/promises";
import { startTalk } from "../talk";
import type { OrderItem, OrderRecord, Tx } from "../tx";
import {
  type Affected,
  askTheMail,
  isSettled,
  moneyFor,
  newBagFor,
  newBagOrMoney,
  type Solved,
} from "./solve";
import { answeredByReport, type StopReason, stopBag } from "./stops";

// A customer says that something is wrong (docs/PROBLEMS.md). The rule `decideProblem` says what happens first; here it
// happens, in one transaction: the report, the new bag or the refund, the question to the shop, the messages.

export interface ReportDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

export interface ReportRecord extends ReportFacts {
  readonly id: string;
  readonly orderId: string;
  readonly kind: ProblemKind;
  readonly itemId: string | null;
  readonly bags: number;
  readonly wants: Remedy;
  readonly answers: Readonly<Record<string, string>>;
}

export interface NewReport {
  readonly order: OrderRecord;
  readonly item: OrderItem | null;
  readonly bags: number;
  readonly kind: ProblemKind;
  readonly wants: Remedy;
  readonly amount: number;
  readonly note: string | null;
  readonly photos: readonly string[];
  readonly answers: Readonly<Record<string, string>>;
  readonly status: ReportStatus;
  readonly decidedBy: string | null;
  readonly costOn: Payer | null;
  readonly phone: string | null;
  readonly by: { readonly kind: string; readonly userId?: string };
  readonly at: Date;
}

export interface ReportWish {
  readonly kind: ProblemKind;
  /** Which coffee. Needed when the order has more than one, and the kind is about a bag. */
  readonly itemId: string | null;
  readonly bags: number;
  readonly wants: "new_bag" | "refund" | null;
  readonly note: string | null;
  /** Pictures that were sent before. */
  readonly uploads: readonly string[];
  /** What we asked on the way: "looked", "off", "tip", "ill", "smell". */
  readonly answers: Readonly<Record<string, string>>;
  /** Only for a call about safety. */
  readonly phone: string | null;
}

/** Which page comes next. */
export type ReportNext =
  "solved" | "person" | "tip" | "photo" | "calling" | "asked_shop" | "declined" | "choose" | "fine";

export interface Reported {
  readonly reportId: string;
  readonly next: ReportNext;
}

const NEXT: Readonly<Record<ReportNow["is"], ReportNext>> = {
  tries_tip: "tip",
  needs_photo: "photo",
  asks_shop: "asked_shop",
  with_us: "person",
  we_call: "calling",
  they_choose: "choose",
  solved: "solved",
  said_no: "declined",
  closed: "fine",
};

/** The bag exists, and somebody may have it in their hands. A shop can forget to press "Hand over". */
const MAY_BE_IN_HAND: readonly OrderRecord["status"][] = [
  "roasted",
  "ready",
  "shipped",
  "fulfilled",
  "expired",
];

/** Does this report make sense for an order in this state? */
export function canReport(order: OrderRecord, kind: ProblemKind, now: Date): boolean {
  const { status, fulfillment } = order;
  if (status === "draft" || order.isTest) return false;
  const isDone = status === "fulfilled" && !order.neverLeft;
  const safety = HANDLING[kind].first === "call";
  if (status === "cancelled" || status === "refunded") return safety || HANDLING[kind].group === "payment";
  switch (kind) {
    case "late":
      return fulfillment === "shipping" && status === "shipped" && isLate(order, now);
    case "not_here":
      return fulfillment === "shipping" && isDone;
    case "damaged_box":
      return fulfillment === "shipping" && (status === "shipped" || isDone);
    // The mail tells us, and the order asks by itself (`order_choice`).
    case "came_back_address":
    case "came_back_carrier":
      return false;
    // While nobody has to be there it is no mistake of the shop. Somebody can also say it in the evening, at home.
    case "shop_closed":
      return fulfillment === "pickup" && status === "ready" && wasOpen(order.shop, order.readyAt ?? now, now);
    case "not_ready":
    case "not_found":
      return fulfillment === "pickup" && status === "ready";
    case "given_to_someone_else":
      return fulfillment === "pickup" && isDone;
    case "charged_twice":
    case "refund_missing":
    case "discount_missing":
      return true;
    // About the bag or the coffee in it. A gift without an address, and a bag that nobody has set aside yet, were in no hands.
    default:
      return MAY_BE_IN_HAND.includes(status);
  }
}

/** "The shop is closed": for somebody who stands there. */
export const canSayClosed = (order: OrderRecord, now: Date): boolean =>
  canReport(order, "shop_closed", now) && isOpenNow(order.shop, now);

/** After the last day we had promised. */
export const isLate = (order: OrderRecord, now: Date): boolean =>
  order.arrives !== null && localTime(now, order.shop.timeZone).day > order.arrives.until;

/** So many days after it was in their hands as the city had promised. null: it is not there yet, or the kind has no deadline. */
export function reportUntil(order: OrderRecord, kind: ProblemKind): PlainDate | null {
  if (!HANDLING[kind].hasDeadline || order.status !== "fulfilled") return null;
  return addDays(localTime(order.statusSince, order.shop.timeZone).day, order.shop.market.reportDays);
}

const daysSince = (order: OrderRecord, now: Date): number =>
  order.status === "fulfilled"
    ? daysBetween(
        localTime(order.statusSince, order.shop.timeZone).day,
        localTime(now, order.shop.timeZone).day,
      )
    : 0;

/** Kinds that are about the whole box or the whole order, never about one bag in it. */
const ABOUT_ALL: readonly ProblemKind[] = [
  "late",
  "not_here",
  "shop_closed",
  "not_ready",
  "not_found",
  "given_to_someone_else",
  "charged_twice",
  "refund_missing",
  "discount_missing",
];

export function affectedBy(order: OrderRecord, wish: Pick<ReportWish, "kind" | "itemId" | "bags">): Affected {
  const all = order.items.reduce((n, i) => n + i.quantity, 0);
  if (ABOUT_ALL.includes(wish.kind)) return { item: null, bags: all };
  const only = order.items.length === 1 ? order.items[0] : undefined;
  const item = wish.itemId ? order.items.find((i) => i.id === wish.itemId) : only;
  if (!item) {
    if (wish.kind === "damaged_box" && !wish.itemId) return { item: null, bags: all };
    throw new Refused("invalid_request", { field: "itemId" });
  }
  // Taste is one bag, whatever they bought.
  const bags = wish.kind === "not_my_taste" ? 1 : wish.bags;
  if (!Number.isInteger(bags) || bags < 1 || bags > item.quantity) {
    throw new Refused("invalid_request", { field: "bags" });
  }
  return { item, bags };
}

const isOff = (word: string | undefined): word is Off => (OFF as readonly string[]).includes(word ?? "");

/** "Send" (Web 3.12, 3.23, 3.24, 3.29, 3.31, 3.32, 3.33). */
export const makeReportProblem =
  ({ unit, clock }: ReportDeps) =>
  (who: Who, number: string, wish: ReportWish): Promise<Reported> =>
    unit.run(who, async (tx) => {
      const now = clock.now();
      const order = await tx.orders.get({ number });
      // "Tastes old" is no taste, so it does not use up the one refund for taste.
      const kind =
        wish.kind === "not_my_taste" && wish.answers.off === "tasted_old" ? "burnt_or_stale" : wish.kind;
      if (!canReport(order, kind, now)) throw new Refused("too_late", { status: order.status, kind });
      const affected = affectedBy(order, { ...wish, kind });
      const { item } = affected;
      const { market } = order.shop;

      // The same thing told twice is one report. A tip or a missing photo goes on where it stopped.
      const before = await tx.problems.openLike(order.id, item?.id ?? null, kind);
      if (before && before.state.is !== "tries_tip" && before.state.is !== "needs_photo") {
        return { reportId: before.id, next: NEXT[before.state.is] };
      }

      const photos = await tx.uploads.use(wish.uploads, "problem", now);
      const money = await moneyFor(tx, order, affected, kind);
      const seen = await tx.problems.counts({
        person: order.person,
        productId: item?.productId ?? null,
        roastedOn: item?.roastedOn ?? null,
        at: now,
        without: before?.id ?? null,
      });
      const decision = decideProblem(
        {
          kind,
          amountCents: money.amount,
          daysSince: daysSince(order, now),
          hasPhoto: photos.length + (before?.photos.length ?? 0) > 0,
          customerReports: seen.byCustomer + 1,
          batchReports: seen.aboutRoast + 1,
          tasteRefundUsed: seen.tasteRefundOn !== null,
          shopsDelay: kind === "late" && (await isShopsDelay(tx, order, now)),
          secondTime: order.newBag !== null || isSettled(order, affected),
        },
        {
          reportDays: market.reportDays,
          autoUpToCents: market.autoApproveCents,
          personFromReports: market.personFromReports,
          batchFromReports: market.batchFromReports,
        },
      );
      if (decision.next === "too_late")
        throw new Refused("too_late", { why: "report_days", days: market.reportDays });

      const answers: Record<string, string> = { ...wish.answers };
      if (seen.tasteRefundOn && decision.next === "no") answers.before = seen.tasteRefundOn;
      const wants: Remedy = wish.wants ?? HANDLING[kind].remedies[0] ?? "answer";
      const by = byCustomer(who);
      // Their bank has the money already, or is about to decide. What the rule would give, they would have twice.
      const next = gives(decision.next) && (await isWithTheBank(tx, order)) ? "person" : decision.next;
      return THEN[next]({
        ...{ tx, order, kind, wish, wants, answers, affected, before, photos, money, by, now },
        pays: decision.pays,
        isForBatch: decision.checkBatch,
      });
    });

/** A report that is new, or goes on, with everything that the rule knew about it. */
interface Told {
  readonly tx: Tx;
  readonly order: OrderRecord;
  readonly kind: ProblemKind;
  readonly wish: ReportWish;
  readonly wants: Remedy;
  /** What they have tapped on the way. The tips that we give are written down with it. */
  readonly answers: Record<string, string>;
  readonly affected: Affected;
  /** It waited for a photo, or for another try. */
  readonly before: Awaited<ReturnType<Tx["problems"]["openLike"]>>;
  readonly photos: readonly string[];
  readonly money: Awaited<ReturnType<typeof moneyFor>>;
  readonly pays: Payer;
  /** Several people say it about the same roast. */
  readonly isForBatch: boolean;
  readonly by: ReturnType<typeof byCustomer>;
  readonly now: Date;
}

async function write(it: Told, status: ReportStatus): Promise<string> {
  const { tx, order, kind, wish, affected, before, photos, by, now } = it;
  const about = {
    status,
    bags: affected.bags,
    wants: it.wants,
    amount: it.money.amount,
    note: wish.note?.trim() || null,
    answers: it.answers,
    decidedBy: status === "approved" || status === "declined" ? "rule" : null,
    costOn: it.pays,
    phone: status === "calling" ? wish.phone : null,
    at: now,
  };
  if (before) {
    await tx.problems.goOn(before.id, { ...about, photos });
    return before.id;
  }
  const { id } = await tx.problems.add({ ...about, order, item: affected.item, kind, photos, by });
  await tx.orders.note(order.id, "problem_reported", now, by, kind);
  return id;
}
const mail = ({ tx, order }: Told, email: string, reportId: string, about: Record<string, string> = {}) =>
  tx.outbox.add({ kind: "email", email, about: { orderId: order.id, reportId, ...about } });
/** The shop hears of everything it can do something about. Taste reaches it as a total only. */
async function tellShop(it: Told, reportId: string): Promise<void> {
  if (HANDLING[it.kind].roasterySees === "all")
    await mail(it, "shop_problem", reportId, it.isForBatch ? { batch: "yes" } : {});
}
const give = ({ tx, order, kind, affected, pays, by, now }: Told, reportId: string, wants: SolvedWith) =>
  newBagOrMoney(tx, { order, reportId, kind, affected, wants, pays, by, signed: "rule", now });
type SolvedWith = Solved["with"];
async function solve(it: Told, reportId: string, wants: SolvedWith): Promise<void> {
  const { tx, order, now } = it;
  const done = await give(it, reportId, wants);
  await tx.orders.note(order.id, "problem_decided", now, { kind: "system" }, done.with);
  await mail(it, done.with === "new_bag" ? "problem_solved" : "refund", reportId);
}
const wanted = (it: Told): SolvedWith => (it.wants === "refund" ? "refund" : "new_bag");

/** After these something goes back without a person. When somebody could get hurt, we call in any case. */
const gives = (next: ReturnType<typeof decideProblem>["next"]): boolean =>
  next === "solve" || next === "try" || next === "check";

/** What the rule can say, and what happens then. */
const THEN: Readonly<
  Record<Exclude<ReturnType<typeof decideProblem>["next"], "too_late">, (it: Told) => Promise<Reported>>
> = {
  photo: async (it) => ({ reportId: await write(it, "waits_for_photo"), next: "photo" }),
  no: async (it) => {
    const reportId = await write(it, "declined");
    await mail(it, "said_no", reportId);
    return { reportId, next: "declined" };
  },
  person: async (it) => {
    const reportId = await write(it, "open");
    await mail(it, "report_got", reportId);
    await tellShop(it, reportId);
    return { reportId, next: "person" };
  },
  try: async (it) => {
    const { tx, order, answers, affected, before, now } = it;
    if (!isOff(answers.off)) throw new Refused("invalid_request", { field: "off" });
    const tips = before ? [] : await tipsNow(tx, order, affected.item, answers.off, now);
    if (tips.length > 0 && answers.tip !== "tried") {
      answers.tips = tips.join(",");
      return { reportId: await write(it, "tip_given"), next: "tip" };
    }
    const reportId = await write(it, "approved");
    await solve(it, reportId, "refund");
    return { reportId, next: "solved" };
  },
  check: (it) =>
    it.kind === "not_here"
      ? lookedNextDoor(it)
      : HANDLING[it.kind].group === "payment"
        ? somebodyLooks(it)
        : shopLooks(it),
  call: weCall,
  solve: (it) =>
    it.kind === "shop_closed" || it.kind === "not_ready"
      ? theyChoose(it, it.kind)
      : it.kind === "discount_missing"
        ? discountComes(it)
        : rightAway(it),
};

/** Boxes marked "delivered" often stand next door. The page asked, and they looked. */
async function lookedNextDoor(it: Told): Promise<Reported> {
  if (it.answers.looked !== "yes") throw new Refused("invalid_request", { field: "looked" });
  const reportId = await write(it, "approved");
  await solve(it, reportId, wanted(it));
  await tellShop(it, reportId);
  return { reportId, next: "solved" };
}

/** 3.33 has shown every payment, and something is still not right. So a person looks. */
async function somebodyLooks(it: Told): Promise<Reported> {
  const reportId = await write(it, "open");
  await mail(it, "report_got", reportId);
  return { reportId, next: "person" };
}

async function shopLooks(it: Told): Promise<Reported> {
  const { tx, order, kind, now } = it;
  const reportId = await write(it, "waits_for_shop");
  const until = shopAnswersBy(order.shop, now, order.shop.market.shopAnswerHours);
  await tx.problems.askShop({ reportId, roasteryId: order.shop.id, answerBy: until, at: now });
  await tx.orders.note(order.id, "shop_asked", now, { kind: "system" }, kind);
  await tx.outbox.add({ kind: "email", email: "shop_question", about: { reportId } });
  // Whoever stands at the counter reads the answer right there.
  if (kind === "not_found") await startTalk(tx, { order, about: "not_found", reportId, now });
  else await mail(it, "report_got", reportId);
  return { reportId, next: "asked_shop" };
}

/** Somebody could get hurt. */
async function weCall(it: Told): Promise<Reported> {
  const { tx, order, kind, wish, affected, money, now } = it;
  const phone = wish.phone?.replace(/[^\d+]/g, "") ?? "";
  if (phone.length < 10) throw new Refused("invalid_request", { field: "phone" });
  const reportId = await write(it, "calling");
  // First of all it leaves the shelf, and everybody who has it hears of it.
  const message: StopReason =
    kind === "foreign_object" ? "something_in_it" : kind === "felt_ill" ? "felt_ill" : "mold";
  const stop = { shop: order.shop, kind: "safety", by: "rule", actor: null, message, now } as const;
  const stops = affected.item ? await stopBag(tx, affected.item, stop) : [];
  await tx.outbox.add({ kind: "alarm", about: { what: "safety", reportId } });
  const isPaidBack = money.coffee > 0 && !(await isWithTheBank(tx, order));
  if (isPaidBack) {
    await give(it, reportId, "refund");
    await answeredByReport(tx, order.id, stops, now);
  }
  await mail(it, isPaidBack ? "refund" : "report_got", reportId);
  await tellShop(it, reportId);
  return { reportId, next: "calling" };
}

async function theyChoose(it: Told, kind: "shop_closed" | "not_ready"): Promise<Reported> {
  const { tx, order, now } = it;
  const reportId = await write(it, "approved");
  await askWhatNow(tx, order, reportId, kind, now);
  // They stand there right now, and one tap in the shop says when it opens.
  if (kind === "shop_closed") await ring(tx, order, "door", now);
  await tellShop(it, reportId);
  return { reportId, next: "choose" };
}

async function discountComes(it: Told): Promise<Reported> {
  const { tx, order, now } = it;
  const missing = await missingDiscount(tx, order, now);
  if (missing === null || !(await tx.checkouts.redeemLate(order, missing.ruleId, missing.amount)))
    return { reportId: await write(it, "closed"), next: "fine" };
  const reportId = await write(it, "approved");
  const { amount } = missing;
  await giveDiscountBack(tx, { order, amount, reportId, now });
  await mail(it, "refund", reportId);
  return { reportId, next: "solved" };
}

async function rightAway(it: Told): Promise<Reported> {
  const { tx, order, kind, now } = it;
  const reportId = await write(it, "approved");
  await solve(it, reportId, wanted(it));
  if (kind === "damaged_box") await askTheMail(tx, order, "damaged", now);
  // One that the shop gave away late is not lost: the mail is in time with it.
  if (kind === "late" && it.pays === "platform") await askTheMail(tx, order, "lost", now);
  await tellShop(it, reportId);
  return { reportId, next: "solved" };
}

/** The $3.00 that should have come off, worked out like at the checkout. null: everything is as it should be. */
export async function missingDiscount(
  tx: Tx,
  order: OrderRecord,
  now: Date,
): Promise<{ readonly ruleId: string; readonly amount: Cents } | null> {
  if (order.ours > 0 || order.newBag) return null;
  const { market } = order.shop;
  const rule = (await tx.shopping.discountRules([market.id], order.placedAt ?? now)).get(market.id);
  if (!rule) return null;
  const seen = (await tx.shopping.history([order.shop.id], order.person, { without: order.checkoutId })).get(
    order.shop.id,
  );
  const amount = firstOrderDiscount(rule, {
    coffee: order.coffee,
    fee: order.commission,
    acquisition: order.acquisition,
    orderSeq: order.orderSeq,
    hadItBefore: seen?.hadDiscount ?? false,
  });
  return amount > 0 ? { ruleId: rule.id, amount } : null;
}

/** The tips that fit this bag. */
export async function tipsNow(
  tx: Tx,
  order: OrderRecord,
  item: OrderItem | null,
  off: Off,
  now: Date,
): Promise<readonly Tip[]> {
  if (!item) return [];
  const [coffee] = await tx.shopping.menu([item.variantId]);
  const best = coffee && item.roastedOn ? bestDays(coffee, item.roastedOn) : null;
  return tipsFor(off, {
    ground: item.grind !== "whole_bean",
    today: localTime(now, order.shop.timeZone).day,
    bestFrom: best?.from ?? null,
  });
}

/** The door was closed, or the bag was not ready: another day, sent for free, or the money (Web 3.21). */
async function askWhatNow(
  tx: Tx,
  order: OrderRecord,
  reportId: string,
  kind: ProblemKind,
  now: Date,
): Promise<void> {
  const asked = await tx.choices.asked(order.id);
  await withoutTheMissing(tx, order, now, false);
  await tx.choices.close(order.id, "outdated", now);
  const today = localTime(now, order.shop.timeZone).day;
  await tx.choices.open(order, {
    kind: "shop_closed",
    options: CHOICES.shop_closed.options.filter((o) => o !== "ship" || order.shop.ships),
    withoutAnswer: whenSilent("shop_closed", { asked }),
    answerBy: eveningOf(addDays(today, 1), order.shop.timeZone),
    offers: { reportId, what: kind },
    at: now,
  });
}

export interface ProblemPage {
  readonly order: OrderRecord;
  readonly kind: ProblemKind;
  readonly affected: Affected;
  readonly possible: boolean;
  readonly until: PlainDate | null;
  readonly first: (typeof HANDLING)[ProblemKind]["first"];
  readonly photo: (typeof HANDLING)[ProblemKind]["photo"];
  /** What comes back for one bag, for two, and so on. */
  readonly refunds: readonly number[];
  readonly newBag: {
    readonly roastOn: PlainDate;
    readonly pickupFrom: Date;
    readonly arrives: { readonly from: PlainDate; readonly until: PlainDate } | null;
  } | null;
  /** When it tastes best. A bag that is too fresh may only need a few days. */
  readonly best: { readonly from: PlainDate; readonly until: PlainDate } | null;
  /** Their one refund for taste is used, on this day. */
  readonly tasteRefundOn: PlainDate | null;
  /** One of us reads it first, and answers until then. */
  readonly personAnswersBy: Date | null;
}

/** What a page has to know before anybody presses "Send". Nothing is written. */
export const makeLookAtProblem =
  ({ unit, clock }: ReportDeps) =>
  (who: Who, number: string, kind: ProblemKind, itemId: string | null): Promise<ProblemPage> =>
    unit.look(who, async (tx) => {
      const now = clock.now();
      const order = await tx.orders.get({ number });
      const about = affectedBy(order, { kind, itemId, bags: 1 });
      const most = about.item && kind !== "not_my_taste" ? about.item.quantity : 1;
      const refunds: number[] = [];
      for (let bags = 1; bags <= most; bags++) {
        refunds.push((await moneyFor(tx, order, { ...about, bags }, kind)).amount);
      }
      const wantsBag = HANDLING[kind].remedies.includes("new_bag");
      const plan = wantsBag ? await newBagFor(tx, order, about, now) : null;
      const [coffee] = about.item ? await tx.shopping.menu([about.item.variantId]) : [];
      const seen = await tx.problems.counts({
        person: order.person,
        productId: about.item?.productId ?? null,
        roastedOn: about.item?.roastedOn ?? null,
        at: now,
        without: null,
      });
      const { market } = order.shop;
      const person =
        (refunds[0] ?? 0) > market.autoApproveCents ||
        seen.byCustomer + 1 >= market.personFromReports ||
        order.newBag !== null ||
        isSettled(order, about);
      return {
        order,
        kind,
        affected: about,
        possible: canReport(order, kind, now),
        until: reportUntil(order, kind),
        first: HANDLING[kind].first,
        photo: HANDLING[kind].photo,
        refunds,
        newBag: plan && {
          roastOn: plan.roast.roastOn,
          pickupFrom: plan.roast.pickupFrom,
          arrives: plan.arrives,
        },
        best: coffee && about.item?.roastedOn ? bestDays(coffee, about.item.roastedOn) : null,
        tasteRefundOn: seen.tasteRefundOn,
        personAnswersBy: person ? answerBy(now, order.shop.timeZone, order.shop.market.answerHours) : null,
      };
    });

/** "Ask us to look again" (Web 3.16). Once: the second answer is final. */
export const makeLookAgain =
  ({ unit, clock }: ReportDeps) =>
  (
    who: Who,
    reportId: string,
    o: { readonly note: string; readonly uploads: readonly string[] },
  ): Promise<void> =>
    unit.run(who, async (tx) => {
      const now = clock.now();
      const report = await tx.problems.get(reportId);
      const state = reportNow(report);
      if (state.is !== "said_no" || !state.mayAskAgain) throw new Refused("too_late");
      // They have told us the same once more in the meantime, and somebody reads that one.
      if (await tx.problems.openLike(report.orderId, report.itemId, report.kind))
        throw new Refused("too_late", { why: "told_again" });
      const note = o.note.trim();
      if (note.length < 3) throw new Refused("invalid_request", { field: "note" });
      const photos = await tx.uploads.use(o.uploads, "problem", now);
      await tx.problems.lookAgain(reportId, { note, photos, at: now });
      await tx.outbox.add({
        kind: "email",
        email: "report_got",
        about: { orderId: report.orderId, reportId, look: "2" },
      });
    });

/** "It turned up" (Web 3.26). A new bag that is on its way already stays theirs. */
export const makeTurnedUp =
  ({ unit, clock }: ReportDeps) =>
  (who: Who, reportId: string): Promise<void> =>
    unit.run(who, async (tx) => {
      const now = clock.now();
      const report = await tx.problems.get(reportId);
      const { is } = reportNow(report);
      if (is === "closed") return;
      if (!["tries_tip", "needs_photo", "asks_shop", "with_us"].includes(is)) throw new Refused("too_late");
      await tx.problems.close(reportId, "turned_up", now);
      await tx.orders.note(report.orderId, "problem_decided", now, byCustomer(who), "turned_up");
    });

/** The bag that it is about can have left the order since then: its money went back at once, because nobody should drink it. */
export async function reportAndOrder(
  tx: Tx,
  reportId: string,
): Promise<{ readonly report: ReportRecord; readonly order: OrderRecord; readonly affected: Affected }> {
  const report = await tx.problems.get(reportId);
  const order = await tx.orders.get({ id: report.orderId });
  const item = [...order.items, ...order.gone].find((i) => i.id === report.itemId) ?? null;
  if (report.itemId && !item) throw new NotFound("order line");
  return { report, order, affected: { item, bags: report.bags } };
}

/** Somebody waits longer for one of us than the hours that we have named. We hear it once a day, on a working day. */
export const makeRingLateAnswers =
  ({ unit, clock }: ReportDeps) =>
  (): Promise<number> =>
    unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const today = localTime(now, OUR_TIME_ZONE).day;
      if (nextWorkday(today) !== today) return 0;
      const waiting = await tx.problems.waitForUs(now);
      const late = waiting.filter((x) => "answerBy" in x && x.answerBy < now).length;
      if (late === 0 || !(await tx.once(`answers late ${today}`))) return 0;
      await tx.outbox.add({ kind: "alarm", about: { what: "answers_late", many: String(late), day: today } });
      return 1;
    });

/** No photo, or no answer to our question, for a week: closed. It can be told again until the days for it are over. */
export const makeCloseQuietReports =
  ({ unit, clock }: ReportDeps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const since = new Date(now.getTime() - REPORT_WAITS_DAYS * 86_400_000);
    const quiet = await unit.run(SYSTEM, (tx) => tx.problems.quietSince(since));
    return oneByOne(quiet, (id) =>
      unit.run(SYSTEM, async (tx) => {
        await tx.problems.get(id);
        await tx.problems.close(id, "unfinished", now);
        return 1;
      }),
    );
  };
